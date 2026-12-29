/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * CARLOS EMR Project
 * https://github.com/carlos-emr/carlos
 */
package io.github.carlos_emr.carlos.form.engine.store;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;

/** Lets a test of a package in another directory register the inventory that is published with it. */
public final class SiteInventory {
    private SiteInventory() { }

    /** @return what the database of this province does not have, in words */
    public static List<String> apply(StoreDatabase database, JsonNode inventory, String province) {
        return database.inventory.apply(inventory, province).stream().map(Object::toString).toList();
    }
}
