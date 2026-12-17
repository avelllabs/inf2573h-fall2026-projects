import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';
import {PGlite} from '@electric-sql/pglite';
const raw=fs.readFileSync(new URL('../../shared/nutrition.ts',import.meta.url),'utf8');
const{scaleNutrients,sumNutrients,emptyNutrients}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(raw,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
function facts(value,basis){return{schemaVersion:1,foodId:'test:round',name:'Synthetic portion',brand:null,barcode:null,serving:{amount:basis,unit:'g',household:null},state:'raw',nutrients:{...emptyNutrients(),proteinG:value},source:{kind:'user_label',reference:'Synthetic fixture',retrievedAt:null},notes:null};}
test('portion rounding follows PostgreSQL numeric for source decimals and scientific notation',async()=>{
 const db=new PGlite();try{for(const[value,quantity,basis]of[[18.33,150,100],[0.01,150,100],[1.005,100,100],[2.675,100,100],[0.0175,100,100],[1e-7,10000,0.001],[10000,0.01,9999.99],[3.51,257.82,100],[0.1,0.29,0.007]]){
  const result=await db.query('select round($1::numeric*$2::numeric/$3::numeric,2)::text as amount',[String(value),String(quantity),String(basis)]);
  assert.equal(scaleNutrients(facts(value,basis),quantity,'g').proteinG,Number(result.rows[0].amount),`${value} × ${quantity} / ${basis}`);
 }assert.equal(scaleNutrients(facts(18.33,100),150,'g').proteinG,27.5);}finally{await db.close();}
});
test('daily totals round the decimal sum once and preserve unknown coverage',()=>{
 const result=sumNutrients([{...emptyNutrients(),proteinG:1.005},{...emptyNutrients(),proteinG:0.01},emptyNutrients()]);
 assert.equal(result.known.proteinG,1.02);assert.equal(result.missingCounts.proteinG,1);assert.equal(result.complete.proteinG,false);assert.equal(result.known.kcal,null);
});
