/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
package io.github.carlos_emr.carlos.form.structured.assembler;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;
import java.util.ResourceBundle;

/** Writes the localized screen definition of one package layout, and the wording of the bundle keys it names. */
public final class DumpLabels {
    private static final ObjectMapper JSON = new ObjectMapper();

    public static void main(String[] args) throws Exception {
        for (String line : Files.readAllLines(Path.of(args[0]))) {
            String[] job = line.split("\t"); // form json, presentation json or -, output
            var display = (ObjectNode) JSON.readTree(Path.of(job[0]).toFile());
            JsonNode presentation = "-".equals(job[1]) ? null : JSON.readTree(Path.of(job[1]).toFile());
            var out = JSON.createObjectNode();
            var labels = new NativeFormLabels(Locale.ENGLISH);
            labels.localize(display, presentation);
            out.set("definition", display);
            if (presentation != null) {
                // The same screen with a token in place of each translated phrase shows where the phrase is used.
                var tokens = (ObjectNode) JSON.readTree(Path.of(job[0]).toFile());
                presentation.get("labels").fieldNames().forEachRemaining(location -> {
                    var pointer = com.fasterxml.jackson.core.JsonPointer.compile(location);
                    var parent = tokens.at(pointer.head());
                    String token = "\u27e6" + location + "\u27e7";
                    if (parent instanceof ObjectNode object) object.put(pointer.last().getMatchingProperty(), token);
                    else ((com.fasterxml.jackson.databind.node.ArrayNode) parent)
                            .set(pointer.last().getMatchingIndex(), com.fasterxml.jackson.databind.node.TextNode.valueOf(token));
                });
                out.set("tokens", tokens);
                out.set("messages", presentation.get("labels"));
                out.set("buttonMessages", presentation.get("buttons"));
            }
            out.set("labels", JSON.valueToTree(labels.buttons(presentation)));
            out.set("layout", JSON.valueToTree(NativeFormLabels.layout(presentation)));
            Files.writeString(Path.of(job[2]), JSON.writeValueAsString(out));
        }
        var all = JSON.createObjectNode();
        for (String language : List.of("en", "fr", "es", "pl", "pt-BR")) {
            var bundle = ResourceBundle.getBundle("oscarResources", Locale.forLanguageTag(language),
                    ResourceBundle.Control.getNoFallbackControl(ResourceBundle.Control.FORMAT_PROPERTIES));
            var node = all.putObject(language);
            for (Enumeration<String> keys = bundle.getKeys(); keys.hasMoreElements();) {
                String key = keys.nextElement();
                if (key.matches("(global|form|colcamex)\\..*")) node.put(key, bundle.getString(key));
            }
        }
        Files.writeString(Path.of(args[1]), JSON.writeValueAsString(all));
    }
}
