// Harmless initial counters live outside migrations; no identities or product records are seeded.
export const reviewSeedStatements=[
 "INSERT OR IGNORE INTO review81_nafs_stats_aggregate(name,value) VALUES('visitors',0),('teachers',0)",
 "INSERT OR IGNORE INTO review81_site_operation_totals(kind,total) VALUES('pdf_prepared',0),('learning_completed',0)",
];
const initialized=new WeakMap();
export async function bootstrapReviewCounters(db){
 if(!initialized.has(db))initialized.set(db,db.batch(reviewSeedStatements.map(sql=>db.prepare(sql))).catch(error=>{initialized.delete(db);throw error;}));
 await initialized.get(db);
}
