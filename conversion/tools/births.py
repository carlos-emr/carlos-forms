#!/usr/bin/env python3
# Copyright (c) 2026 CARLOS Contributors. All Rights Reserved.
# SPDX-License-Identifier: AGPL-3.0-only
"""British Columbia labour, birth and newborn records: formbcbirthsummo.jsp, formbcbirthsummo2008.jsp, formbcnewbornpg*.jsp."""
from behaviour import Behaviour
from forms import form
from rules import walk


class Timed(Behaviour):
    TIMES = []  # what the original checked before saving (checkAllTimes)

    def rules(self, questions):
        super().rules(questions)
        for key in self.TIMES:
            self.checks.append({'id': 'time-' + key, 'valid': {'or': [{'missing': {'item': key}}, {'and': [{'consistsOf': [{'item': key}, '0123456789:']}, {'contains': [{'item': key}, ':']}, self.within(key, 0, 23), self.within(key, 1, 59)]}]},
                                'items': [key], 'severity': 'error', 'on': ['save'], 'scope': 'edited', 'message': f'{self.said(questions[key]["text"])}: type the time as hours and minutes, for example 14:05.'})

    @staticmethod
    def within(key, index, last):
        """valTime took 9:5, and a time without hours or without minutes, such as 8: for 8:00."""
        part = {'at': [{'split': [{'item': key}, ':']}, index]}
        return {'or': [{'missing': part}, {'and': [{'answered': {'number': part}}, {'ge': [{'number': part}, 0]}, {'le': [{'number': part}, last]}]}]}

    @staticmethod
    def said(text):
        return text.rstrip(' :.')


@form('bc-newborn-2008')
class Newborn2008(Timed):
    HOSPITAL = {'fact': 'site.setting.BCAR_hospital'}

    def rules(self, questions):
        super().rules(questions)
        # showDef of formbcnewbornpg1.jsp 144 and 567, formBCNewBorn2008pg1.jsp 546: without the site setting the box was not shaded, and a double click did nothing.
        self.commands['writeHospital'] = {'steps': [{'do': 'assign', 'when': {'answered': self.HOSPITAL}, 'assign': [{'item': 'c_hospitalName', 'value': self.HOSPITAL}]}]}
        self.events.append({'on': 'doubleClick', 'items': ['c_hospitalName'], 'command': 'writeHospital'})

    def after_layout(self, out):
        super().after_layout(out)
        out['styles'].append({'select': '.site-value', 'set': {'background-color': '#ccccff'}})  # .spe of bcArStyle.css
        for node in walk(out['pages']):
            if node.get('item') == 'c_hospitalName' and node.get('kind') in ('field', 'mirror'):
                node['styleWhen'] = [{'when': {'answered': self.HOSPITAL}, 'classes': ['site-value']}]


@form('bc-newborn')
class Newborn(Newborn2008):
    TIMES = ['pg1_delRomBirthTime', 'pg1_routProEyeTime', 'pg1_routProVitTime', 'pg1_Time', 'ar2_9Test1Time']

    def rules(self, questions):
        super().rules(questions)
        # The database of the original stored 9:5 as 09:05 and 8: as 08:00. These columns take a time only with two digits for the minutes.
        time = {'var': 'time'}
        part = lambda index: {'trim': {'first': [{'at': [{'split': [time, ':']}, index]}, '0']}}
        whole = {'concat': [part(0), ':', {'padLeft': [part(1), 2, '0']}]}
        self.commands['completeTime'] = {'arguments': {'time': 'item'}, 'steps': [
            {'do': 'assign', 'when': {'and': [{'contains': [time, ':']}, {'missing': {'at': [{'split': [time, ':']}, 2]}}, {'ne': [time, whole]}]}, 'assign': [{'item': time, 'value': whole}]}]}
        self.events += [{'on': 'change', 'items': [key], 'command': {'name': 'completeTime', 'with': {'time': key}}} for key in self.TIMES]


@form('bc-labourbirth', 'bc-birth-sum-2008')
class Birth(Timed):
    TIMES = [f'birTimeHour{number}' for number in range(1, 6)]

    def special_icon(self, screen, node, paper, source):
        """A date and a time in one box: the calendar of the original asked for both."""
        target = source.get('target') or node.get('data', {}).get('target')
        if target not in ('admisDateTime', 'dischargeDateTime'):
            return super().special_icon(screen, node, paper, source)
        self.commands['enterMoment'] = {'arguments': {'moment': 'item'}, 'steps': [
            {'do': 'ask', 'message': 'Date', 'type': 'date', 'value': {'fact': 'today'}, 'as': 'day'},
            {'do': 'stop', 'when': {'missing': {'var': 'day'}}},
            {'do': 'ask', 'message': 'Time (hours:minutes)', 'type': 'text', 'as': 'time'},
            {'do': 'alert', 'when': {'missing': {'minutes': {'var': 'time'}}}, 'message': 'Type the time as hours and minutes, for example 14:05.', 'stop': True},
            {'do': 'assign', 'assign': [{'item': {'var': 'moment'}, 'value': {'concat': [{'format': [{'var': 'day'}, 'dd/MM/yyyy']}, ' ', {'var': 'time'}]}}]}]}
        made = {'kind': 'button', 'command': {'name': 'enterMoment', 'with': {'moment': target}}, 'label': screen.wording(node['attributes'].get('aria-label') or node['attributes']['title']),
                'appearance': 'plain', 'items': [{'kind': 'icon', 'icon': 'calendar'}], 'classes': []}
        screen.decorate(made, node, paper, 'icon')
        return screen.finish(made)

    def rules(self, questions):
        super().rules(questions)
        self.questions = questions
        # calc1, calc2, calc3 and calcRup: whole hours, and the minutes that are left. calcLOS and calcPPLOS: whole hours.
        moment = {number: (questions[f'birTimeHour{number}']['text'].partition(' HOURS')[0].capitalize(), [{'item': f'birTimeDate{number}'}, self.clock({'item': f'birTimeHour{number}'})])
                  for number in range(1, 6)}
        admitted, discharged = ((questions[key]['text'], self.both(key)) for key in ('admisDateTime', 'dischargeDateTime'))
        self.duration('calculateFirstStage', moment[2], moment[3], 'birDurHour1', 'birDurMin1')
        self.duration('calculateSecondStage', moment[3], moment[4], 'birDurHour2', 'birDurMin2')
        self.duration('calculateThirdStage', moment[4], moment[5], 'birDurHour3', 'birDurMin3')
        self.duration('calculateRupture', moment[1], moment[4], 'birDurRupHour')
        self.duration('calculateStayAfterBirth', moment[5], discharged, 'ppLos')
        self.duration('calculateStay', admitted, discharged, 'conLos')

    @staticmethod
    def clock(text):
        """The original also understood 9:5."""
        part = lambda index: {'at': [{'split': [text, ':']}, index]}
        return {'concat': [part(0), ':', {'padLeft': [part(1), 2, '0']}]}

    def both(self, key):
        """Free text with the date in the characters 1 to 10 and the time from character 12."""
        return [{'toDate': [{'slice': [{'item': key}, 0, 10]}, 'day-first']}, self.clock({'slice': [{'item': key}, 11]})]

    def duration(self, name, start, end, hours, minutes=None):
        """
        A double click asks for the calculation, as before. COR-15: the minutes of the ruptured membranes always have two digits. COR-88: with
        a moment missing or impossible, the end before the start, or a result that the column cannot hold, nothing is written and a message says why.
        """
        between = {'elapsed': start[1] + end[1]}
        whole, rest = {'text': {'idiv': [between, 60]}}, {'text': {'mod': [between, 60]}}
        result = {'concat': [whole, ':', {'padLeft': [rest, 2, '0']}]} if hours == 'birDurRupHour' else whole
        stop = lambda when, message: {'do': 'alert', 'when': when, 'message': message + ' Nothing was calculated.', 'stop': True}
        absent = lambda moment: {'missing': {'elapsed': moment[1] * 2}}
        unclear = 'No complete date and time (dd/mm/yyyy and hours:minutes): '
        self.commands[name] = {'steps': [
            stop({'and': [absent(start), absent(end)]}, f'{unclear}{start[0]}; {end[0]}.'),
            stop(absent(start), f'{unclear}{start[0]}.'), stop(absent(end), f'{unclear}{end[0]}.'),
            stop({'lt': [between, 0]}, f'{end[0]} is earlier than {start[0]}. Check both dates and times.'),
            stop({'gt': [{'length': result}, self.questions[hours]['maxLength']]}, f'The time from {start[0]} to {end[0]} is longer than this box can hold. Check both dates.'),
            {'do': 'assign', 'assign': [{'item': hours, 'value': result}] + ([{'item': minutes, 'value': rest}] if minutes else [])}]}
        self.events.append({'on': 'doubleClick', 'items': [hours], 'command': name})
