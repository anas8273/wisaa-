// Fit to editorial distractors only. Never learns from teacher or student data.
export function features(a,b){
 const normalize=s=>String(s).toLowerCase().replace(/[\u064b-\u065f]/g,'').trim();
 a=normalize(a);b=normalize(b);
 const ratio=(a,b)=>Math.min(a,b)/Math.max(1,a,b);
 const tokens=s=>s.split(/\s+/),kind=s=>/\d|[٠-٩]/.test(s)?1:/[a-z]/.test(s)?2:0;
 const A=new Set(a),B=new Set(b);
 return [1,ratio(a.length,b.length),ratio(tokens(a).length,tokens(b).length),
 Number(kind(a)===kind(b)),Number(a.startsWith('ال')===b.startsWith('ال')),
 Number(a.slice(-1)===b.slice(-1)),[...A].filter(c=>B.has(c)).length/Math.max(A.size,B.size,1)];
}
export const weights=[-3.588267, 1.675324, 1.571409, 0.090165, 0.625383, 1.08196, 1.666493];
export const affinity=(a,b,w=weights)=>features(a,b).reduce((sum,x,i)=>sum+x*w[i],0);
