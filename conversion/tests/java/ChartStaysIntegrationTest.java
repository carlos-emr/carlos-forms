/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * CARLOS EMR Project
 * https://github.com/carlos-emr/carlos
 */
package io.github.carlos_emr.carlos.form.engine.lifecycle;

import static io.github.carlos_emr.carlos.form.engine.store.StoreDatabase.PATIENT;
import static org.assertj.core.api.Assertions.assertThat;

import io.github.carlos_emr.carlos.form.engine.compiler.DefaultPackageCompiler;
import io.github.carlos_emr.carlos.form.engine.expression.DefaultExpressionCompiler;
import io.github.carlos_emr.carlos.form.engine.expression.ValueType;
import io.github.carlos_emr.carlos.form.engine.operation.DeclaredOperations;
import io.github.carlos_emr.carlos.form.engine.operation.FormOperation;
import io.github.carlos_emr.carlos.form.engine.operation.OperationResult;
import io.github.carlos_emr.carlos.form.engine.store.StoreDatabase;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * Name, address and telephone numbers that a clinician types into a packaged form go into the record of the form only: opening, saving, correcting and
 * "Synchronize" through the services of the engine, on the BC relations of a real MariaDB, leave every row of every demographic table as it was.
 * The directory of the packed packages is in the property {@value #PACKAGES}.
 */
@Tag("integration")
class ChartStaysIntegrationTest {
    static final String PACKAGES = "native.forms.test.packages";
    private static final Map<String, String> CHART = Map.of("patient.lastName", "FAKE-Store", "patient.firstName", "FAKE-Test", "patient.address", "1 FAKE Street", "patient.city", "FAKE-Ville",
            "patient.phone", "555-0100", "patient.hin", "9876543210", "patient.birthDate", "1980-01-01");

    private static Map<String, List<Map<String, String>>> chart(StoreDatabase database) {
        var rows = new LinkedHashMap<String, List<Map<String, String>>>();
        for (var table : database.rows("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'demographic%' AND TABLE_TYPE = 'BASE TABLE' ORDER BY 1")) {
            rows.put(table.get("name"), database.bytes(table.get("name"), "1 = 1"));
        }
        return rows;
    }

    /** Text as {@link StoreDatabase#bytes} shows it. */
    private static String stored(String text) {
        return HexFormat.of().withUpperCase().formatHex(text.getBytes(StandardCharsets.UTF_8));
    }

    /** Checksum of every table, so that the test can say what a save has written at all. */
    private static Map<String, String> sums(StoreDatabase database) {
        var sums = new LinkedHashMap<String, String>();
        for (var table : database.rows("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY 1")) {
            sums.put(table.get("name"), database.rows("CHECKSUM TABLE `" + table.get("name") + "`").getFirst().get("Checksum"));
        }
        return sums;
    }

    @ParameterizedTest
    @CsvSource({"bc-ar-2012, formBCAR2012, c_surname, c_givenName, c_phone, c_address, c_city", "bc-ar-2007, formBCAR2007, c_surname, c_givenName, c_phone, c_address, c_city",
            "bc-ar, formBCAR, c_surname, c_givenName, c_phone, c_address, c_city", "bc-inr, formBCINR, c_surname, c_givenName, c_phone1,,"})
    void shouldLeaveEveryDemographicRow_whenFormStoresAnotherIdentity(String form, String table, String last, String first, String phone, String address, String city) throws Exception {
        var database = new StoreDatabase(StoreDatabase.PACKAGED);
        try {
            database.sql("CREATE TEMPORARY TABLE kept_source AS SELECT * FROM native_form_source WHERE source_key = ?", table);
            database.sql("DELETE FROM native_form_source WHERE source_key = ?", table);
            database.sql("DELETE FROM " + table + " WHERE demographic_no = ?", PATIENT);
            database.grant("/chart-stays/" + form + ".json");
            var site = new FakeClinic(new FakeClinic.Stores(database.backends(), database.directory(), database.ledger(), database.drafts(), database.deliveries(), database.transactions(), () -> chart(database)));
            site.patient = PATIENT;
            site.facts.putAll(CHART);
            site.facts.put("patient.birthDate", java.time.LocalDate.parse(CHART.get("patient.birthDate")));
            var text = new FormOperation.Port(ValueType.TEXT, false, false);
            site.reads("directory.provider@1", (_, _) -> OperationResult.ok(List.of()), Map.of("active", new FormOperation.Port(ValueType.BOOLEAN, false, true), "withNumber", new FormOperation.Port(ValueType.TEXTS, false, true)))
                    .lists(Map.of("lastName", ValueType.TEXT, "firstName", ValueType.TEXT, "number", ValueType.TEXT));
            site.reads("lab.results@1", (_, _) -> OperationResult.ok(List.of()), Map.of("codes", new FormOperation.Port(ValueType.TEXTS, false, true), "origin", new FormOperation.Port(ValueType.TEXT, false, true),
                            "since", new FormOperation.Port(ValueType.DATE, false, false), "limit", new FormOperation.Port(ValueType.DECIMAL, false, true)))
                    .lists(Map.of("labId", ValueType.TEXT, "date", ValueType.DATE, "value", ValueType.TEXT, "issue", ValueType.TEXT));
            var plan = site.install(new DefaultPackageCompiler(new DefaultExpressionCompiler(), DeclaredOperations.facts(), site.catalogue()).compile(Path.of(System.getProperty(PACKAGES), form)));
            site.forms.granted.put(plan.manifest(), Set.of(table));

            var before = chart(database);
            assertThat(before.get("demographic")).anySatisfy(row -> assertThat(row).containsEntry("last_name", stored("FAKE-Store")));
            var sums = sums(database);

            // A new record starts with the chart. The clinician types another name, address and telephone number and saves.
            var edit = FakeClinic.edit(site.open(form, "new").token()).set(last, "FAKE-Other").set(first, "FAKE-Robin").set(phone, "555-0199");
            if (address != null) edit.set(address, "9 FAKE Road").set(city, "FAKE-Town");
            site.save(edit);
            String record = database.one("SELECT MAX(ID) FROM " + table + " WHERE demographic_no = ?", PATIENT);
            assertThat(database.only(table, "ID = " + record)).as("the save took place").containsEntry(last, stored("FAKE-Other")).containsEntry(first, stored("FAKE-Robin")).containsEntry(phone, stored("555-0199"));
            assertThat(chart(database)).isEqualTo(before);

            // The saved record is opened, corrected and saved again.
            site.day("2026-03-11");
            site.save(FakeClinic.edit(site.open(form, record).token()).set(last, "FAKE-Third"));
            String second = database.one("SELECT MAX(ID) FROM " + table + " WHERE demographic_no = ?", PATIENT);
            assertThat(second).isNotEqualTo(record);
            assertThat(database.only(table, "ID = " + second)).containsEntry(last, stored("FAKE-Third")).containsEntry(first, stored("FAKE-Robin"));
            assertThat(chart(database)).isEqualTo(before);

            // "Synchronize" takes the chart into the record, never the record into the chart. The INR sheet has no such link.
            if (address != null) {
                site.day("2026-03-12");
                site.save(FakeClinic.edit(site.open(form, second).token()).refresh(last, first));
                String third = database.one("SELECT MAX(ID) FROM " + table + " WHERE demographic_no = ?", PATIENT);
                assertThat(database.only(table, "ID = " + third)).containsEntry(last, stored("FAKE-Store")).containsEntry(first, stored("FAKE-Test")).containsEntry(address, stored("9 FAKE Road"));
                assertThat(chart(database)).isEqualTo(before);
            }

            var after = sums(database);
            var written = new TreeSet<String>();
            after.forEach((name, sum) -> { if (!java.util.Objects.equals(sum, sums.get(name))) written.add(name); });
            System.out.println("WRITTEN " + form + " " + written + " of " + after.size() + " tables; demographic tables compared: " + before.keySet());
            assertThat(written).contains(table).noneMatch(name -> name.startsWith("demographic"));

            // The comparison sees a change: without this line the test would prove nothing.
            database.sql("UPDATE demographic SET last_name = 'FAKE-Other' WHERE demographic_no = ?", PATIENT);
            assertThat(chart(database)).isNotEqualTo(before);
        } finally {
            database.sql("DELETE FROM " + table + " WHERE demographic_no = ?", PATIENT);
            database.sql("DELETE FROM native_form_source WHERE source_key = ?", table);
            database.sql("INSERT INTO native_form_source SELECT * FROM kept_source");
            database.close();
        }
    }
}
