// Offline D1-style transaction tests using real production and private SQL.
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {relay} from '../cloudflare/published81/wisaa/forms-relay28.mjs';
import {reviewDatabase} from '../cloudflare/published81/review81-database.js';
import {WisaaError} from '../cloudflare/published81/wisaa/wisaa-http.mjs';

function d1(conn) {
  return {
    prepare(sql) {
      const prepared = conn.prepare(sql);
      return {bind(...args){
        const read=()=>prepared.all(...args).map(r=>({...r}));
        return {
          first:()=>read()[0]||null,
          run:()=>prepared.columns().length ? {results: read()} : {meta:prepared.run(...args)}
        };
      }};
    },
    batch(statements) {
      conn.exec('BEGIN IMMEDIATE');
      try {
        const values = statements.map(s=>s.run());
        conn.exec('COMMIT');
        return values;
      } catch(error) {
        conn.exec('ROLLBACK');
        throw error;
      }
    }
  };
}
const opaque = (n=24)=>randomBytes(n).toString('base64url');
const actor={scopeId:'school-1',teacherId:'teacher-1'};
const foreign={...actor,teacherId:'teacher-2'};
const outside={...actor,scopeId:'school-2'};
const bad=(p,status)=>assert.rejects(p,e=>e instanceof WisaaError && e.status===status);
for(const review of [false,true]){
  const conn = new DatabaseSync(':memory:');
  conn.exec('PRAGMA foreign_keys=ON');
  const path=review?'../drizzle/0014_review81_wisaa_forms_relay.sql':'../cloudflare/migrations/0023_wisaa_forms_relay.sql';
  const sql=await readFile(new URL(path,import.meta.url),'utf8');
  conn.exec(sql);conn.exec(sql);
  const db=review ? reviewDatabase(d1(conn)) : d1(conn);
  const rowCount=t=>conn.prepare('SELECT COUNT(*) AS n FROM '+(review?'review81_':'')+'wisaa_relay_'+t).get().n;
  const room=opaque(),second=opaque(),third=opaque(),id=opaque(),other=opaque();
  const t=1_800_000_000_000;
  let now=t;
  const call=(op,parts={},owner=actor)=>relay(db,owner,{room,op,...parts},now);
  const a={id,index:0,count:2,data:opaque(350)};
  const b={...a,index:1,data:opaque(60)};
  const result=opaque(120);
  await bad(call('open',{},null),401);
  await bad(call('open',{room:'bad'}),422);
  await bad(call('unknown'),422);
  await bad(call('open',{scopeId:'override'}),422);
  assert.deepEqual(await call('open'),{});
  assert.deepEqual(await call('result',{id}),{});
  await bad(call('open'),409);
  await call('open',{room:second},outside);
  await bad(call('open',{room:third}),409);
  for(const stranger of [foreign,outside]){
    assert.deepEqual(await call('check',{},stranger),{online:false});
    await bad(call('close',{},stranger),404);
    await bad(call('ping',{},stranger),404);
    await bad(call('put',a,stranger),409);
  }
  now=t+44999;
  assert.deepEqual(await call('check'),{online:true});
  now++;
  assert.deepEqual(await call('check'),{online:false});
  await bad(call('put',a),409);
  assert.deepEqual(await call('ping'),{});
  assert.deepEqual(await call('check'),{online:true});
  for(const patch of [{id:'bad'}, {count:0}, {count:47}, {index:-1}, {index:2}, {index:'0'},
    {data:''}, {data:'='},{data:'مفتاح'}, {data:'A'.repeat(524289)}, {question:'text'}])
    await bad(call('put',{...a,...patch}),422);
  await call('put',b);
  await call('put',b);
  assert.equal(rowCount('parts'),1);
  await bad(call('put',{...b,data:opaque()}),409);
  await bad(call('put',{...a,count:1}),409);
  await bad(call('put',{...a,id:other}),409);
  await bad(call('commit',{id}),409);
  await bad(call('finish',{id,data:result}),409);
  await bad(call('get',{id,index:1}),404);
  assert.deepEqual(await call('ping'),{});
  assert.deepEqual(await call('result',{id}),{});
  await call('put',a);
  await bad(call('commit',{id,count:3}),409);
  await call('commit',{id,count:2});
  await bad(call('cancel',{id}),409);
  await call('commit',{id});
  assert.deepEqual(await call('ping'),{id,count:2});
  await bad(call('put',a),409);
  for(const stranger of [foreign,outside]){
    await bad(call('commit',{id},stranger),409);
    await bad(call('get',{id,index:0},stranger),404);
    await bad(call('finish',{id,data:result},stranger),409);
    await bad(call('result',{id},stranger),404);
  }
  for(const {index,data} of [a,b]) assert.deepEqual(await call('get',{id,index}),{data});
  await bad(call('finish',{id,data:'z'.repeat(32769)}),422);
  await call('finish',{id,data:result});
  await call('finish',{id,data:result});
  await bad(call('finish',{id,data:opaque()}),409);
  assert.equal(rowCount('parts'),0);
  await bad(call('get',{id,index:0}),404);
  assert.deepEqual(await call('ping'),{});
  assert.deepEqual(await call('result',{id}),{data:result});
  await bad(call('put',a),409);
  await call('put',{...a,id:other});
  await bad(call('cancel',{id:other},foreign),409);
  await call('cancel',{id:other});
  assert.equal(rowCount('parts'),0);
  await call('put',{...a,id:other});
  now+=600000;
  await call('ping');
  await bad(call('put',{...b,id:other}),409);
  const fresh=opaque();
  await call('put',{...a,id:fresh,count:1,data:'X'.repeat(524288)});
  await call('commit',{id:fresh});
  assert.deepEqual(await call('ping'),{id:fresh,count:1});
  assert.deepEqual(await call('result',{id}),{data:result});
  assert.equal(rowCount('parts'),1);
  await call('close');
  assert.equal(rowCount('parts'),0);
  assert.equal(rowCount('jobs'),0);
  assert.equal(rowCount('rooms'),1);
  await bad(call('result',{id}),404);
  now=t+7199999;
  await call('ping',{room:second},outside);
  now++;
  await bad(call('ping',{room:second},outside),404);
  assert.deepEqual(await call('check',{room:second},outside),{online:false});
  await call('open',{room:third});
  assert.equal(rowCount('rooms'),1);
  assert.deepEqual(conn.prepare('PRAGMA foreign_key_check').all(),[]);
  conn.close();
  await bad(call('check',{room:third}),503);
  console.log('PASS '+(review?'private':'production')+' SQL: replay, access, expiry, limits, ordered transfer, exactly one active job, stale recovery, immutable completion and cleanup.');
}
