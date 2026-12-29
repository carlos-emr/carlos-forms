/*
 * Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
'use strict';
/*
 * Antenatal record of 2012 against the scripts of formbcar2012pg1.jsp to formbcar2012pg3.jsp in OSCAR 19 and in original CARLOS.
 *
 *   node --test tests/bc-ar-2012.test.js
 */
require('./antenatal-suite.cjs').suite('bc-ar-2012', '2012', {
    visits: 16, metricOn: 1, weeksName: 'fundus', nos: ['ar2_labHivTest', 'ar2_labHBsAg', 'ar2_labGBSTest', 'ar2_labEdin', 'ar2_amnioCutOff'],
    lists: [['hospital', 'Hospdiv', [[1, 'c_hospital']]], ['type of birth', 'Delidiv', [1, 2, 3, 4, 5].map(row => [1, 'pg1_deliType' + row])], ['contraception', 'Contradiv', [[1, 'pg1_contrMethod']]]]
});
