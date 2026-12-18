// Private-review namespace only. The recovered public modules remain byte-for-byte intact.
export const REVIEW_PREFIX = 'review81_';
const identifier = /^(?:classroom_[a-z0-9_]+|wisaa_[a-z0-9_]+|nafs_(?:school[a-z0-9_]*|site_[a-z0-9_]+|stats_[a-z0-9_]+|content_[a-z0-9_]+)|site_(?:operation_[a-z0-9_]+|users(?:_[a-z0-9_]+)?|visitors(?:_[a-z0-9_]+)?))$/i;
const rewriteName = value => identifier.test(value) ? REVIEW_PREFIX + value : value;
// SQL strings and comments are deliberately preserved, including JSON paths and literals.
export function prefixReviewSql(sql) {
  return String(sql).replace(/'(?:''|[^'])*'|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/|`(?:``|[^`])*`|"(?:""|[^"])*"|\[(?:[^\]])*\]|\b[A-Za-z_][A-Za-z_0-9]*\b/g, token => {
    if (token[0] === "'" || token.startsWith('--') || token.startsWith('/*')) return token;
    const quote = token[0];
    if (quote === '`' || quote === '"' || quote === '[') return quote + rewriteName(token.slice(1,-1)) + token.at(-1);
    return rewriteName(token);
  });
}
const facadeCache = new WeakMap();
export function reviewDatabase(database) {
  if (facadeCache.has(database)) return facadeCache.get(database);
  const statements = new WeakMap();
  function statement(raw,sql,args=[]) {
    const wrapped = new Proxy(raw,{get(target,key){
      if(key==='bind')return(...values)=>statement(target.bind(...values),sql,values);
      const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
    }});
    statements.set(wrapped,{raw,sql,args});return wrapped;
  }
  const facade = new Proxy(database,{get(target,key){
    if(key==='prepare')return sql=>statement(target.prepare(prefixReviewSql(sql)),String(sql));
    if(key==='exec')return sql=>target.exec(prefixReviewSql(sql));
    if(key==='dump')return()=>{throw Error('private_review_database_export_disabled');};
    if(key==='withSession')return(...args)=>reviewDatabase(target.withSession(...args));
    if(key==='batch')return list=>{
      const raw=[];
      for(const item of list){
        const info=statements.get(item);if(!info)throw Error('private_review_unscoped_statement');
        raw.push(info.raw);
        // The original teacher code reset (including write-integrity guarded SQL) must also release the native claim atomically.
        if(/^UPDATE\s+classroom_students\s+SET\s+code_hash\s*=\s*\?\s+WHERE\s+id\s*=\s*\?\s+AND\s+assignment_id\s*=\s*\?(?:\s+AND\b[\s\S]*?)?(?:\s+RETURNING\s+id)?\s*;?$/i.test(info.sql.trim()))
          raw.push(target.prepare('DELETE FROM review81_native_student_owners WHERE student_id=? AND EXISTS(SELECT 1 FROM review81_classroom_students s WHERE s.id=? AND s.assignment_id=? AND s.code_hash=?)').bind(info.args[1], info.args[1], info.args[2], info.args[0]));
      }
      return target.batch(raw);
    };
    const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
  }});
  facadeCache.set(database,facade);return facade;
}
