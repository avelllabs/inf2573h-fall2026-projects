"""Validate and import Form's curated exercise reference catalog. Python stdlib only."""
from __future__ import annotations

import argparse
from contextlib import closing
from datetime import date, datetime, timezone
from decimal import Decimal
import hashlib
import json
import math
from pathlib import Path
import re
import sqlite3
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
DEFAULT_SOURCE = ROOT / 'catalog.json'
DEFAULT_DATABASE = ROOT / 'generated/catalog.sqlite'
MODES = {'strength', 'cardio', 'mobility', 'mixed'}
DIFFICULTIES = {'beginner', 'intermediate', 'advanced'}
PATTERNS = {'squat','lunge','hip_extension','horizontal_push','anti_extension','anti_lateral_flexion','anti_rotation','trunk_flexion','step','plantar_flexion','vertical_pull','vertical_push','shoulder_abduction','elbow_flexion','horizontal_pull','elbow_extension','carry','hinge','knee_extension','knee_flexion','hip_abduction','locomotion','cycling','elliptical','rowing','jump','spinal_mobility','stretch','crawl'}
# These are verified 2024 rows, not a general strength-workout lookup table.
MET_ROWS = {'17355':('compendium_walk',3.8),'01214':('compendium_bike',4.0),
            '02048':('compendium_conditioning',5.0),'02071':('compendium_conditioning',5.0),
            '02065':('compendium_conditioning',9.3),'17200':('compendium_walk',4.8),
            '12020':('compendium_run',7.5),'02068':('compendium_conditioning',11.0)}


def canonical(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def digest(value: object) -> str:
    return hashlib.sha256(canonical(value).encode('utf-8')).hexdigest()


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def nonempty(value: object, label: str, maximum: int = 3000) -> None:
    require(isinstance(value, str) and 0 < len(value.strip()) <= maximum, f'{label}: expected nonempty text')


def bilingual(value: object, label: str) -> None:
    require(isinstance(value, dict) and set(value) == {'en','zh'}, f'{label}: expected en/zh object')
    for language in ('en','zh'):
        nonempty(value[language], f'{label}.{language}')


def collection(data: dict, key: str) -> dict[str, dict]:
    rows = data.get(key)
    require(isinstance(rows, list) and len(rows) > 0, f'{key}: expected records')
    out = {}
    for row in rows:
        require(isinstance(row, dict), f'{key}: expected object')
        identifier = row.get('id')
        require(isinstance(identifier,str) and re.fullmatch(r'[a-z][a-z0-9_]{0,95}',identifier) is not None, f'{key}: invalid id')
        require(identifier not in out, f'{key}: duplicate id {identifier}')
        out[identifier] = row
    return out


def references(values: object, known: dict, label: str, required: bool = False) -> None:
    require(isinstance(values,list), f'{label}: expected list')
    require(all(isinstance(value,str) for value in values), f'{label}: expected string ids')
    require(len(values) == len(set(values)), f'{label}: duplicate ids')
    require(not required or len(values) > 0, f'{label}: missing reference')
    require(all(value in known for value in values), f'{label}: unknown reference')


def validate(data: dict) -> dict:
    require(isinstance(data,dict) and type(data.get('schemaVersion')) is int and data['schemaVersion']==1, 'Unsupported schemaVersion')
    version = data.get('catalogVersion')
    require(isinstance(version,str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}\.\d+',version) is not None, 'Invalid catalogVersion')
    date.fromisoformat(version.split('.')[0])
    date.fromisoformat(data.get('checkedOn',''))
    for key in ('editorialScope','muscleRoleNote'):
        nonempty(data.get(key),key)
    for key in ('safetyNotice','energySystemNote','energyEstimateNote'):
        bilingual(data.get(key),key)
    groups = {key:collection(data,key) for key in ('sources','muscles','equipment','energyReferences','exercises')}
    sources,muscles,equipment,energy,exercises = [groups[key] for key in ('sources','muscles','equipment','energyReferences','exercises')]
    for key in ('safetySourceIds','energySourceIds'):
        references(data.get(key),sources,key,True)
    for row in sources.values():
        for key in ('title','publisher','rights','usage'):
            nonempty(row.get(key),f'{row["id"]}.{key}')
        parsed=urlsplit(row.get('url',''))
        require(parsed.scheme=='https' and bool(parsed.hostname) and parsed.username is None, f'{row["id"]}: source URL must be public HTTPS')
        date.fromisoformat(row.get('checkedOn',''))
    for row in muscles.values():
        for key in ('nameEn','nameZh','region'): nonempty(row.get(key),key)
    for row in equipment.values():
        for key in ('nameEn','nameZh','category'): nonempty(row.get(key),key)
        references(row.get('sourceIds'),sources,f'{row["id"]}.sourceIds',True)
        require(isinstance(row.get('setupCues'),list) and len(row['setupCues'])>0,'Equipment setup cues required')
        for entry in row['setupCues']: bilingual(entry,'setupCues')
    codes=set()
    for row in energy.values():
        code=row.get('activityCode')
        require(code in MET_ROWS and code not in codes,'Unknown/duplicate MET activity code; review the official table before extending')
        codes.add(code)
        expected_source,expected_met=MET_ROWS[code]
        require(row.get('sourceId')==expected_source and row['sourceId'] in sources,'Wrong MET source')
        require(type(row.get('met')) in (int,float) and math.isfinite(row['met']) and row['met']==expected_met,'MET must equal the verified 2024 source value')
        require(row.get('id')=='met_2024_'+code,'MET id must preserve edition and activity code')
        require(row.get('population')=='adults_19_59' and row.get('scope')=='activity_session' and row.get('estimateNotMeasurement') is True,'MET scope/population/estimate contract changed')
        for key in ('descriptionEn','descriptionZh','conditionsEn','conditionsZh'): nonempty(row.get(key),key)
    allowed_exercise={'id','nameEn','nameZh','trainingMode','movementPattern','difficulty','equipmentIds','primaryMuscleIds','secondaryMuscleIds','techniqueCues','safetyCues','sourceIds','energyReferenceIds','reviewStatus','sourceNotes'}
    for row in exercises.values():
        require(set(row)<=allowed_exercise,f'{row["id"]}: unknown exercise fields (no calorie or prescription defaults)')
        for key in ('nameEn','nameZh'): nonempty(row.get(key),key)
        require(row.get('trainingMode') in MODES,'Invalid training mode')
        require(row.get('movementPattern') in PATTERNS,'Invalid movement pattern')
        require(row.get('difficulty') in DIFFICULTIES,'Invalid difficulty')
        require(row.get('reviewStatus')=='editorial_reviewed','Only editorial reviewed records enter the portable catalog')
        for key,known,required in [('equipmentIds',equipment,False),('primaryMuscleIds',muscles,True),('secondaryMuscleIds',muscles,False),('sourceIds',sources,True),('energyReferenceIds',energy,False)]:
            references(row.get(key),known,f'{row["id"]}.{key}',required)
        require(not(set(row['primaryMuscleIds']) & set(row['secondaryMuscleIds'])),'Muscle roles must not duplicate')
        require(row['trainingMode'] in ('cardio','mixed') or not row['energyReferenceIds'],'No generic session MET attached to isolated strength/mobility moves')
        for reference in row['energyReferenceIds']:
            require(energy[reference]['sourceId'] in row['sourceIds'],'Exercise must link its MET source')
        for key in ('techniqueCues','safetyCues'):
            require(isinstance(row.get(key),list) and len(row[key])>0,f'{key} required')
            for entry in row[key]: bilingual(entry,key)
        for note in row.get('sourceNotes',[]):
            require(isinstance(note,dict) and note.get('sourceId') in row['sourceIds'],'Source note must reference this exercise source')
            require(note.get('scope') in ('editorial_adaptation','energy_reference'),'Unknown source note scope')
            for key in ('noteEn','noteZh'): nonempty(note.get(key),key)
    return {'version':version,'canonicalSha256':digest(data),'counts':{key:len(value) for key,value in groups.items()},'trainingModes':{mode:sum(x['trainingMode']==mode for x in exercises.values()) for mode in sorted(MODES)}}


def read_catalog(path: Path = DEFAULT_SOURCE) -> dict:
    require(path.stat().st_size <= 2_000_000, 'Catalog exceeds the reviewed import size limit')
    data=json.loads(path.read_text(encoding='utf-8-sig'),parse_constant=lambda value: (_ for _ in ()).throw(ValueError(f'Invalid JSON numeric constant {value}')))
    validate(data)
    return data


def open_readonly(database: Path) -> sqlite3.Connection:
    con=sqlite3.connect(database.resolve().as_uri()+'?mode=ro',uri=True)
    con.row_factory=sqlite3.Row
    con.execute('PRAGMA foreign_keys=ON')
    return con


def resolve_version(con: sqlite3.Connection, version: str | None) -> str:
    if version:
        row=con.execute('SELECT version FROM catalog_releases WHERE version=?',(version,)).fetchone()
    else:
        row=con.execute('SELECT version FROM catalog_releases ORDER BY imported_at DESC,rowid DESC LIMIT 1').fetchone()
    require(row is not None,'Catalog version is not imported')
    return row[0]


def import_catalog(data: dict, database: Path = DEFAULT_DATABASE) -> dict:
    report=validate(data)  # Reject malformed input before touching a database.
    database.parent.mkdir(parents=True,exist_ok=True)
    version=report['version']
    with closing(sqlite3.connect(database)) as con:
        con.execute('PRAGMA foreign_keys=ON')
        con.executescript((ROOT/'schema.sql').read_text(encoding='utf-8'))
        with con:
            con.execute('BEGIN IMMEDIATE')
            old=con.execute('SELECT canonical_sha256,imported_at FROM catalog_releases WHERE version=?',(version,)).fetchone()
            if old:
                require(old[0]==report['canonicalSha256'],'Immutable catalog version changed; assign a new version instead of overwriting')
                return {**report,'operation':'unchanged','importedAt':old[1]}
            imported_at=datetime.now(timezone.utc).isoformat()
            con.execute('INSERT INTO catalog_releases VALUES (?,?,?,?,?,?)',(version,1,report['canonicalSha256'],data['checkedOn'],imported_at,canonical(data)))
            for row in data['sources']:
                con.execute('INSERT INTO sources VALUES (?,?,?,?,?,?)',(version,row['id'],row['title'],row['url'],row['checkedOn'],canonical(row)))
            for row in data['muscles']:
                con.execute('INSERT INTO muscles VALUES (?,?,?,?,?)',(version,row['id'],row['nameEn'],row['nameZh'],row['region']))
            for row in data['equipment']:
                con.execute('INSERT INTO equipment VALUES (?,?,?,?,?,?)',(version,row['id'],row['nameEn'],row['nameZh'],row['category'],canonical(row)))
                con.executemany('INSERT INTO equipment_sources VALUES (?,?,?)',[(version,row['id'],source) for source in row['sourceIds']])
            for row in data['energyReferences']:
                con.execute('INSERT INTO energy_references VALUES (?,?,?,?,?,?,?,?)',(version,row['id'],row['sourceId'],row['activityCode'],row['met'],row['population'],row['scope'],canonical(row)))
            for row in data['exercises']:
                search_text=' '.join([row['id'],row['nameEn'],row['nameZh'],row['movementPattern']]).casefold()
                con.execute('INSERT INTO exercises VALUES (?,?,?,?,?,?,?,?,?,?)',(version,row['id'],row['nameEn'],row['nameZh'],search_text,row['trainingMode'],row['movementPattern'],row['difficulty'],row['reviewStatus'],canonical(row)))
                con.executemany('INSERT INTO exercise_equipment VALUES (?,?,?)',[(version,row['id'],value) for value in row['equipmentIds']])
                con.executemany('INSERT INTO exercise_sources VALUES (?,?,?)',[(version,row['id'],value) for value in row['sourceIds']])
                con.executemany('INSERT INTO exercise_energy VALUES (?,?,?)',[(version,row['id'],value) for value in row['energyReferenceIds']])
                for role in ('primary','secondary'):
                    con.executemany('INSERT INTO exercise_muscles VALUES (?,?,?,?)',[(version,row['id'],value,role) for value in row[role+'MuscleIds']])
                for kind in ('technique','safety'):
                    con.executemany('INSERT INTO exercise_cues VALUES (?,?,?,?,?,?)',[(version,row['id'],kind,index,entry['en'],entry['zh']) for index,entry in enumerate(row[kind+'Cues'])])
            require(not con.execute('PRAGMA foreign_key_check').fetchall(),'Foreign key validation failed')
    return {**report,'operation':'imported','importedAt':imported_at}


def audit(database: Path = DEFAULT_DATABASE, version: str | None = None) -> dict:
    with closing(open_readonly(database)) as con:
        version=resolve_version(con,version)
        release=con.execute('SELECT * FROM catalog_releases WHERE version=?',(version,)).fetchone()
        data=json.loads(release['payload_json'])
        report=validate(data)
        require(report['canonicalSha256']==release['canonical_sha256'],'Stored release checksum mismatch')
        for key,table in [('sources','sources'),('muscles','muscles'),('equipment','equipment'),('energyReferences','energy_references'),('exercises','exercises')]:
            count=con.execute(f'SELECT count(*) FROM {table} WHERE version=?',(version,)).fetchone()[0]
            require(count==report['counts'][key],f'{table}: row count mismatch')
        expected={'exercise_equipment':sum(len(x['equipmentIds']) for x in data['exercises']), 'exercise_muscles':sum(len(x['primaryMuscleIds'])+len(x['secondaryMuscleIds']) for x in data['exercises']), 'exercise_sources':sum(len(x['sourceIds']) for x in data['exercises']), 'exercise_energy':sum(len(x['energyReferenceIds']) for x in data['exercises']), 'exercise_cues':sum(len(x['techniqueCues'])+len(x['safetyCues']) for x in data['exercises'])}
        for table,count in expected.items():
            require(con.execute(f'SELECT count(*) FROM {table} WHERE version=?',(version,)).fetchone()[0]==count,f'{table}: relation count mismatch')
        # Compare content too: valid foreign keys and unchanged row counts alone cannot catch
        # a relation silently reassigned to a different but existing equipment/muscle id.
        relation_specs = [
            ('exercise_equipment','exercise_id,equipment_id',{(x['id'],v) for x in data['exercises'] for v in x['equipmentIds']}),
            ('exercise_sources','exercise_id,source_id',{(x['id'],v) for x in data['exercises'] for v in x['sourceIds']}),
            ('exercise_energy','exercise_id,energy_id',{(x['id'],v) for x in data['exercises'] for v in x['energyReferenceIds']}),
            ('exercise_muscles','exercise_id,muscle_id,role',{(x['id'],v,role) for x in data['exercises'] for role in ('primary','secondary') for v in x[role+'MuscleIds']}),
            ('equipment_sources','equipment_id,source_id',{(x['id'],v) for x in data['equipment'] for v in x['sourceIds']}),
            ('exercise_cues','exercise_id,kind,ordinal,en,zh',{(x['id'],kind,i,v['en'],v['zh']) for x in data['exercises'] for kind in ('technique','safety') for i,v in enumerate(x[kind+'Cues'])}),
        ]
        for table,columns,expected_rows in relation_specs:
            actual={tuple(row) for row in con.execute(f'SELECT {columns} FROM {table} WHERE version=?',(version,))}
            require(actual==expected_rows,f'{table}: relation content mismatch')
        for key,table in [('sources','sources'),('equipment','equipment'),('energyReferences','energy_references')]:
            actual={row[0]:json.loads(row[1]) for row in con.execute(f'SELECT id,payload_json FROM {table} WHERE version=?',(version,))}
            require(actual=={row['id']:row for row in data[key]},f'{table}: content mismatch')
        for row in data['exercises']:
            stored=con.execute('SELECT payload_json FROM exercises WHERE version=? AND id=?',(version,row['id'])).fetchone()
            require(stored and json.loads(stored[0])==row,'Stored exercise differs from the release payload')
        require(con.execute('PRAGMA integrity_check').fetchone()[0]=='ok','SQLite integrity check failed')
        require(not con.execute('PRAGMA foreign_key_check').fetchall(),'Foreign key check failed')
        return {**report,'relationships':expected,'integrity':'ok','foreignKeys':'ok','importedAt':release['imported_at'],'scope':'local SQLite reference catalog; no cloud deployment performed by this importer'}


def search(query: str, database: Path = DEFAULT_DATABASE, version: str | None = None, mode: str | None = None, equipment_id: str | None = None, muscle_id: str | None = None, bodyweight_only: bool = False, limit: int = 20) -> list[dict]:
    require(mode is None or mode in MODES,'Invalid mode')
    require(type(limit) is int and 1<=limit<=100,'Limit must be an integer from 1 to 100')
    require(isinstance(query,str) and len(query)<=200,'Invalid query')
    require(not(bodyweight_only and equipment_id),'Choose bodyweight or an equipment filter, not both')
    with closing(open_readonly(database)) as con:
        version=resolve_version(con,version)
        clauses=['e.version=?','instr(e.search_text,?)>0']; values=[version,query.casefold()]
        if mode: clauses.append('e.training_mode=?'); values.append(mode)
        for identifier,table,column in [(equipment_id,'exercise_equipment','equipment_id'),(muscle_id,'exercise_muscles','muscle_id')]:
            if identifier:
                clauses.append(f'EXISTS (SELECT 1 FROM {table} r WHERE r.version=e.version AND r.exercise_id=e.id AND r.{column}=?)'); values.append(identifier)
        if bodyweight_only: clauses.append('NOT EXISTS (SELECT 1 FROM exercise_equipment r WHERE r.version=e.version AND r.exercise_id=e.id)')
        values.append(limit)
        sql='SELECT e.payload_json FROM exercises e WHERE '+' AND '.join(clauses)+' ORDER BY e.name_en,e.id LIMIT ?'
        return [json.loads(row[0]) for row in con.execute(sql,values)]


def show(identifier: str, database: Path = DEFAULT_DATABASE, version: str | None = None) -> dict:
    with closing(open_readonly(database)) as con:
        version=resolve_version(con,version)
        row=con.execute('SELECT payload_json FROM exercises WHERE version=? AND id=?',(version,identifier)).fetchone()
        require(row is not None,'Unknown exercise id for this version')
        exercise=json.loads(row[0])
        release=json.loads(con.execute('SELECT payload_json FROM catalog_releases WHERE version=?',(version,)).fetchone()[0])
        return {'catalogVersion':version,'exercise':exercise,'equipment':[x for x in release['equipment'] if x['id'] in exercise['equipmentIds']], 'muscles':[x for x in release['muscles'] if x['id'] in exercise['primaryMuscleIds']+exercise['secondaryMuscleIds']], 'energyReferences':[x for x in release['energyReferences'] if x['id'] in exercise['energyReferenceIds']], 'sources':[x for x in release['sources'] if x['id'] in exercise['sourceIds']], 'safetyNotice':release['safetyNotice']}


def export_catalog(output: Path, database: Path = DEFAULT_DATABASE, version: str | None = None) -> None:
    require(output.resolve()!=database.resolve(),'Export must not overwrite the database')
    with closing(open_readonly(database)) as con:
        version=resolve_version(con,version)
        payload=json.loads(con.execute('SELECT payload_json FROM catalog_releases WHERE version=?',(version,)).fetchone()[0])
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


def estimate_reference(reference: dict, mass_kg: Decimal, minutes: Decimal) -> dict:
    # No defaults for missing mass/duration and no rate inferred from exercise name.
    require(isinstance(mass_kg,Decimal) and mass_kg.is_finite() and mass_kg>0,'Positive finite mass in kg required')
    require(isinstance(minutes,Decimal) and minutes.is_finite() and minutes>0,'Positive finite duration in minutes required')
    code=reference.get('activityCode')
    require(code in MET_ROWS and type(reference.get('met')) in (int,float) and reference.get('met')==MET_ROWS[code][1],'Unverified reference')
    require(reference.get('id')=='met_2024_'+code and reference.get('sourceId')==MET_ROWS[code][0] and reference.get('population')=='adults_19_59' and reference.get('scope')=='activity_session' and reference.get('estimateNotMeasurement') is True,'Unverified reference scope')
    value=Decimal(str(reference['met']))*mass_kg*minutes/Decimal(60)
    return {'grossKcalEstimate':str(value),'method':'Compendium: 1 MET = 1 kcal/kg/hour','referenceId':reference['id'],'activityConditions':reference['conditionsEn'],'population':reference['population'],'notIndividualMeasurement':True}


def main() -> None:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database',type=Path,default=DEFAULT_DATABASE)
    parser.add_argument('--version')
    sub=parser.add_subparsers(dest='command',required=True)
    for name in ('validate','import'):
        command=sub.add_parser(name); command.add_argument('--source',type=Path,default=DEFAULT_SOURCE)
    sub.add_parser('audit')
    command=sub.add_parser('search'); command.add_argument('query',nargs='?',default=''); command.add_argument('--mode',choices=sorted(MODES)); command.add_argument('--equipment'); command.add_argument('--muscle'); command.add_argument('--bodyweight-only',action='store_true'); command.add_argument('--limit',type=int,default=20)
    command=sub.add_parser('show'); command.add_argument('id')
    command=sub.add_parser('export'); command.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    try:
        if args.command=='validate': result=validate(read_catalog(args.source))
        elif args.command=='import': result=import_catalog(read_catalog(args.source),args.database)
        elif args.command=='audit': result=audit(args.database,args.version)
        elif args.command=='search': result=search(args.query,args.database,args.version,args.mode,args.equipment,args.muscle,args.bodyweight_only,args.limit)
        elif args.command=='show': result=show(args.id,args.database,args.version)
        else:
            export_catalog(args.output,args.database,args.version); result={'operation':'exported','path':str(args.output)}
        print(json.dumps(result,ensure_ascii=False,indent=2))
    except (ValueError, OSError, sqlite3.Error) as exc:
        parser.exit(2,f'Catalog error: {exc}\n')


if __name__=='__main__': main()
