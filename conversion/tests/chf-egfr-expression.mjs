/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
// The generator writes this expression for each visit. "age" is a derived value of its own, so it can change on its own.
const creatinine = {number: {item: 'creatinine'}}, age = {derived: 'age'}, sex = {item: 'sex'};
export const estimate = {if: [{and: [{gt: [creatinine, 0]}, {ge: [age, 18]}, {le: [age, 85]}, {in: [sex, ['F', 'M']]}]},
    {round: [{min2: [{mul: [186, {pow: [{div: [creatinine, 88.4]}, -1.154]}, {pow: [age, -0.203]}, {if: [{eq: [sex, 'F']}, 0.742, 1]}]}, 90]}, 0]}, null]};
