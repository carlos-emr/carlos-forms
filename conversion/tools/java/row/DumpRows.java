/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
package io.github.carlos_emr.carlos.form.structured.row;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import io.github.carlos_emr.carlos.commn.model.Clinic;
import io.github.carlos_emr.carlos.commn.model.Demographic;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Writes what the previous engine compiled into Java for the one-row forms: columns, controls, dates, choices, initial values.
 * Initial values are asked of the original code itself with a chart whose every part is a token such as [patient.firstName],
 * so the composed texts come out exactly as the original composes them.
 */
public final class DumpRows {
    private DumpRows() {}

    private static final LocalDate TODAY = LocalDate.of(1987, 6, 5);

    private static String token(String name) { return "\u27e6" + name + "\u27e7"; }

    private static Demographic chart(boolean realBirth) {
        var chart = new Demographic();
        chart.setDemographicNo(4242);
        chart.setFirstName(token("patient.firstName"));
        chart.setLastName(token("patient.lastName"));
        chart.setSex(token("patient.sex"));
        chart.setAddress(token("patient.address"));
        chart.setCity(token("patient.city"));
        chart.setProvince(token("patient.province"));
        chart.setPostal(token("patient.postal"));
        chart.setHin(token("patient.hin"));
        chart.setVer(token("patient.hinVersion"));
        chart.setHcType(token("patient.hinType"));
        chart.setChartNo(token("patient.chartNo"));
        chart.setFamilyDoctor("<rd>" + token("patient.familyDoctor.name") + "</rd><rdohip>" + token("patient.familyDoctor.number") + "</rdohip>");
        chart.setPhone(token("patient.phone"));
        chart.setPhone2(token("patient.phoneWork"));
        chart.setYearOfBirth(realBirth ? "1961" : token("patient.birthYear"));
        chart.setMonthOfBirth(realBirth ? "02" : token("patient.birthMonth"));
        chart.setDateOfBirth(realBirth ? "03" : token("patient.birthDay"));
        return chart;
    }

    private static Clinic clinic() {
        var clinic = new Clinic();
        clinic.setClinicName(token("clinic.name"));
        clinic.setClinicAddress(token("clinic.address"));
        clinic.setClinicCity(token("clinic.city"));
        clinic.setClinicProvince(token("clinic.province"));
        clinic.setClinicPostal(token("clinic.postal"));
        clinic.setClinicPhone(token("clinic.phone"));
        clinic.setClinicFax(token("clinic.fax"));
        return clinic;
    }

    static List<Map<String, Object>> columns(NativeRowStore.Schema schema) {
        var list = new ArrayList<Map<String, Object>>();
        for (var column : schema.columns().values()) {
            var entry = new LinkedHashMap<String, Object>();
            entry.put("name", column.name());
            entry.put("type", column.type());
            entry.put("nullable", column.nullable());
            entry.put("kind", column.kind() == null ? null : column.kind().name());
            list.add(entry);
        }
        return list;
    }

    private static Map<String, Object> dump(NativeRowForm form) {
        var out = new LinkedHashMap<String, Object>();
        out.put("id", form.id);
        out.put("class", form.formClass);
        out.put("table", form.table);
        out.put("primary", form.primary);
        out.put("columns", columns(form.schema));
        var controls = new LinkedHashMap<String, Object>();
        form.controls.forEach((key, column) -> {
            var control = new LinkedHashMap<String, Object>();
            control.put("column", column.name());
            control.put("page", form.controlPages.get(key));
            control.put("kind", column.kind().name());
            if (form.dates.containsKey(key)) control.put("date", form.dates.get(key));
            if (form.readOnly(key)) control.put("readOnly", true);
            if (!form.choices(key).isEmpty()) control.put("choices", form.choices(key));
            if (form.group(key) != null) control.put("group", form.group(key));
            if (form.screening() && NativeAntenatalScreening.CODES.containsKey(key)) control.put("code", NativeAntenatalScreening.CODES.get(key));
            controls.put(key, control);
        });
        out.put("controls", controls);
        out.put("maxYear", form.maxYear());
        out.put("dayFirst", form.dayFirst());
        out.put("browserPrint", form.browserPrint());
        out.put("markers", form.markers());
        out.put("pages", form.pages());
        out.put("routes", form.routes());
        out.put("view", form.view());
        out.put("navigation", form.navigation().name());
        out.put("groups", form.groups().stream().map(group -> group.stream().sorted().toList()).toList());
        var fresh = NativeRowPrefill.fresh(form, chart(false), clinic(), TODAY);
        var dated = NativeRowPrefill.fresh(form, chart(true), clinic(), TODAY);
        out.put("fresh", new TreeMap<>(fresh));
        var known = new TreeMap<String, String>();
        dated.forEach((column, value) -> { if (!java.util.Objects.equals(value, fresh.get(column))) known.put(column, value); });
        out.put("withBirthDate", known);
        var row = new HashMap<String, String>();
        form.columns.keySet().forEach(name -> row.put(name, token(name)));
        out.put("details", new TreeMap<>(NativeRowPrefill.details(form, row)));
        if (form.screening()) out.put("scores", NativeAntenatalScreening.SCORES);
        if (form.birth()) out.put("timing", NativeBirthWorkflow.timing(form));
        if (form.growth()) out.put("growth", NativeGrowthWorkflow.specification(form == NativeRowForm.GROWTH_INFANT));
        return out;
    }

    public static void main(String[] arguments) throws Exception {
        var out = new LinkedHashMap<String, Object>();
        for (var form : NativeRowForm.values()) out.put(form.id, dump(form));
        Files.writeString(Path.of(arguments[0]), new ObjectMapper().enable(SerializationFeature.INDENT_OUTPUT).writeValueAsString(out));
        System.out.println(out.size() + " forms");
    }
}
