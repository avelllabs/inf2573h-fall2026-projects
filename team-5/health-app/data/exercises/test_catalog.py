from contextlib import closing
from copy import deepcopy
from decimal import Decimal
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import catalog


class CatalogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data=catalog.read_catalog()

    def setUp(self):
        directory=catalog.ROOT/'generated'
        directory.mkdir(exist_ok=True)
        self.temp=tempfile.TemporaryDirectory(prefix='test-',dir=directory)
        self.database=Path(self.temp.name)/'catalog.sqlite'
        self.receipt=catalog.import_catalog(self.data,self.database)

    def tearDown(self):
        self.temp.cleanup()

    def test_real_catalog_counts_modes_and_source_fidelity(self):
        report=catalog.audit(self.database)
        self.assertEqual(report['counts'],{'sources':60,'muscles':19,'equipment':24,'energyReferences':8,'exercises':60})
        self.assertEqual(report['trainingModes'],{'strength':44,'cardio':8,'mobility':5,'mixed':3})
        self.assertEqual(report['integrity'],'ok')
        self.assertEqual(report['foreignKeys'],'ok')
        self.assertEqual(report['canonicalSha256'],catalog.digest(self.data))

    def test_idempotent_retry_preserves_receipt_and_whitespace_is_not_a_new_release(self):
        reserialized=json.loads(json.dumps(self.data,ensure_ascii=True,sort_keys=True))
        again=catalog.import_catalog(reserialized,self.database)
        self.assertEqual(again['operation'],'unchanged')
        self.assertEqual(again['importedAt'],self.receipt['importedAt'])
        with closing(catalog.open_readonly(self.database)) as con:
            self.assertEqual(con.execute('SELECT count(*) FROM catalog_releases').fetchone()[0],1)

    def test_changed_existing_version_rejected_but_new_version_preserves_old_reference(self):
        changed=deepcopy(self.data)
        changed['exercises'][0]['nameEn']='Revised editorial label'
        with self.assertRaisesRegex(ValueError,'Immutable'):
            catalog.import_catalog(changed,self.database)
        self.assertEqual(catalog.show('bodyweight_squat',self.database)['exercise']['nameEn'],'Bodyweight squat')
        changed['catalogVersion']='2026-10-09.2'
        catalog.import_catalog(changed,self.database)
        self.assertEqual(catalog.show('bodyweight_squat',self.database)['exercise']['nameEn'],'Revised editorial label')
        self.assertEqual(catalog.show('bodyweight_squat',self.database,'2026-10-09.1')['exercise']['nameEn'],'Bodyweight squat')
        catalog.audit(self.database,'2026-10-09.1')
        catalog.audit(self.database,'2026-10-09.2')

    def test_invalid_references_and_duplicate_ids_do_not_touch_existing_data(self):
        for mutation in ('equipment','muscle','source','duplicate','unsafe_field','language'):
            changed=deepcopy(self.data); changed['catalogVersion']='2026-10-09.2'
            first=changed['exercises'][0]
            if mutation=='equipment': first['equipmentIds']=['imaginary_machine']
            elif mutation=='muscle': first['primaryMuscleIds']=['all_muscles']
            elif mutation=='source': first['sourceIds']=[]
            elif mutation=='duplicate': changed['exercises'].append(deepcopy(first))
            elif mutation=='unsafe_field': first['kcalPerRep']=5
            else: first['techniqueCues'][0]['zh']=''
            with self.subTest(mutation=mutation),self.assertRaises(ValueError):
                catalog.import_catalog(changed,self.database)
        self.assertEqual(catalog.audit(self.database)['canonicalSha256'],self.receipt['canonicalSha256'])

    def test_failed_mid_import_rolls_back_all_new_release_rows(self):
        changed=deepcopy(self.data); changed['catalogVersion']='2026-10-09.2'
        original=catalog.canonical
        def injected(value):
            if isinstance(value,dict) and value.get('id')=='bodyweight_squat':
                raise RuntimeError('simulated write-time failure')
            return original(value)
        with patch.object(catalog,'canonical',injected),self.assertRaisesRegex(RuntimeError,'simulated'):
            catalog.import_catalog(changed,self.database)
        with closing(catalog.open_readonly(self.database)) as con:
            for table in ('catalog_releases','sources','equipment','exercises','energy_references'):
                column='version'
                self.assertEqual(con.execute(f'SELECT count(*) FROM {table} WHERE {column}=?',('2026-10-09.2',)).fetchone()[0],0)
        catalog.audit(self.database)

    def test_bilingual_search_literal_sql_safety_and_filters(self):
        rows=catalog.search('深蹲',self.database)
        self.assertIn('bodyweight_squat',{x['id'] for x in rows})
        self.assertEqual(catalog.search("' OR 1=1 --",self.database),[])
        self.assertEqual(catalog.search('%',self.database),[])
        self.assertEqual(catalog.search('DUMBBELL',self.database),catalog.search('dumbbell',self.database))
        rows=catalog.search('',self.database,mode='strength',equipment_id='cable_machine',muscle_id='triceps')
        self.assertEqual([x['id'] for x in rows],['cable_triceps_pressdown'])
        self.assertTrue(all(not x['equipmentIds'] for x in catalog.search('',self.database,bodyweight_only=True,limit=100)))
        for limit in (0,101,1.5,True):
            with self.assertRaises(ValueError): catalog.search('',self.database,limit=limit)

    def test_complete_details_and_no_universal_strength_calories(self):
        row=catalog.show('barbell_bench_press',self.database)
        self.assertEqual({x['id'] for x in row['equipment']},{'barbell','weight_plates','bench','squat_rack'})
        self.assertEqual(row['energyReferences'],[])
        self.assertTrue(row['sources'])
        self.assertTrue(row['exercise']['safetyCues'][0]['zh'])
        with self.assertRaisesRegex(ValueError,'Unknown exercise'): catalog.show('imaginary',self.database)
        with self.assertRaisesRegex(ValueError,'version'): catalog.show('push_up',self.database,'2025-01-01.1')

    def test_met_values_conditions_population_and_zero_not_unknown(self):
        for mutation in ('value','population','missing_conditions','wrong_source','strength_mapping'):
            changed=deepcopy(self.data)
            reference=changed['energyReferences'][0]
            if mutation=='value': reference['met']=0
            elif mutation=='population': reference['population']='all_ages'
            elif mutation=='missing_conditions': reference['conditionsZh']=''
            elif mutation=='wrong_source': reference['sourceId']='ace_squat'
            else: changed['exercises'][0]['energyReferenceIds']=[reference['id']]
            with self.subTest(mutation=mutation),self.assertRaises(ValueError): catalog.validate(changed)

    def test_energy_reference_math_has_no_personal_measurement_claim(self):
        reference=next(x for x in self.data['energyReferences'] if x['id']=='met_2024_01214')
        result=catalog.estimate_reference(reference,Decimal('70'),Decimal('30'))
        self.assertEqual(Decimal(result['grossKcalEstimate']),Decimal('140'))
        self.assertTrue(result['notIndividualMeasurement'])
        self.assertEqual(result['population'],'adults_19_59')
        for invalid in (None,70,Decimal('0'),Decimal('-1'),Decimal('NaN'),Decimal('Infinity')):
            with self.subTest(invalid=str(invalid)),self.assertRaises(ValueError):
                catalog.estimate_reference(reference,invalid,Decimal('30'))
        for invalid in (None,Decimal('0'),Decimal('NaN')):
            with self.assertRaises(ValueError): catalog.estimate_reference(reference,Decimal('70'),invalid)

    def test_export_roundtrip_retains_all_provenance_cues_and_source_notes(self):
        output=Path(self.temp.name)/'export.json'
        catalog.export_catalog(output,self.database)
        self.assertEqual(catalog.read_catalog(output),self.data)
        row=catalog.show('band_standing_row',self.database)['exercise']
        self.assertEqual(row['sourceNotes'][0]['scope'],'editorial_adaptation')
        with self.assertRaises(ValueError): catalog.export_catalog(self.database,self.database)

    def test_audit_detects_same_count_relation_tampering(self):
        with closing(sqlite3.connect(self.database)) as con,con:
            con.execute("UPDATE exercise_equipment SET equipment_id='kettlebell' WHERE exercise_id='dumbbell_hammer_curl' AND equipment_id='dumbbells'")
        with self.assertRaisesRegex(ValueError,'relation content mismatch'): catalog.audit(self.database)


if __name__=='__main__': unittest.main(verbosity=2)
