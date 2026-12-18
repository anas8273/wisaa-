'use strict';
(() => {
 const gradeIds=['g3','g6','g9'],subjectIds=['math','reading','science'];
 const normalize=value=>String(value||'').normalize('NFKD').replace(/[\u064b-\u065f\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').toLowerCase();
 const strings=value=>Array.isArray(value)&&value.every(item=>typeof item==='string'&&item.length>0);
 function validate(input){
  if(!input||input.version!==1||!Array.isArray(input.videos)||!input.videos.length||!/^\d{4}-\d{2}-\d{2}$/.test(input.checkedAt||'')||!Number.isFinite(Date.parse(input.checkedAt)))throw Error('Invalid video catalog');
  const ids=new Set(),sourceIds=new Set(),destinations=new Set();
  const videos=input.videos.map(video=>{
   if(!video||typeof video.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(video.id)||ids.has(video.id))throw Error('Duplicate or invalid video id');
   const provider=video.provider===undefined?'youtube':video.provider;
   if(!['youtube','nagwa'].includes(provider))throw Error('Invalid video provider');
   const url=new URL(video.url);
   let sourceId;
   if(provider==='youtube'){
    if(!/^[a-zA-Z0-9_-]{11}$/.test(video.youtubeId||''))throw Error('Invalid YouTube id');
    if(url.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(url.hostname)||url.username||url.password||url.port||url.pathname!=='/watch'||url.searchParams.get('v')!==video.youtubeId)throw Error('Invalid video destination');
    sourceId='youtube:'+video.youtubeId;
   }else{
    const path=url.pathname.match(/^\/scorm-rte\/(?:[a-f0-9]{2}\/){4}[a-f0-9]{24}\/contents\/(?:video\/video\.html|playlist\/(\d+)\/\1\.html)$/);
    if(!/^https:\/\/scorm\.ekb\.eg\//.test(video.url)||url.hostname!=='scorm.ekb.eg'||url.username||url.password||url.port||url.search||url.hash||!path)throw Error('Invalid publisher video destination');
    if(video.providerId!==undefined&&(typeof video.providerId!=='string'||!/^\d+$/.test(video.providerId)||path[1]&&video.providerId!==path[1]))throw Error('Invalid publisher video id');
    sourceId='nagwa:'+(video.providerId||path[1]||url.href);
   }
   const destination=provider+':'+url.href;
   if(sourceIds.has(sourceId)||destinations.has(destination))throw Error('Duplicate video source');
   if(!subjectIds.includes(video.subject)||!strings(video.grades)||!video.grades.length||video.grades.some(g=>!gradeIds.includes(g)||g==='g3'&&video.subject==='science'))throw Error('Invalid learning path');
   if(!['lesson','skill'].includes(video.scope)||!['title','channel','note'].every(key=>typeof video[key]==='string'&&video[key].trim().length>0))throw Error('Missing video description');
   if(!['topics','activityIds','resourceIds','skillTags'].every(key=>strings(video[key])))throw Error('Invalid video associations');
   if(video.questionIds!==undefined&&!strings(video.questionIds))throw Error('Invalid question associations');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(video.checkedAt||'')||video.verification!==(provider==='youtube'?'metadata':'publisher-page'))throw Error('Missing source verification');
   if(video.durationSeconds!==undefined&&(!Number.isInteger(video.durationSeconds)||video.durationSeconds<0))throw Error('Invalid video duration');
   if(video.thumbnail){const thumb=new URL(video.thumbnail);if(provider!=='youtube'||thumb.protocol!=='https:'||!['i.ytimg.com','img.youtube.com'].includes(thumb.hostname)||thumb.username||thumb.password)throw Error('Invalid video image');}
   ids.add(video.id);sourceIds.add(sourceId);destinations.add(destination);
   return {...video,provider,grades:[...new Set(video.grades)],topics:[...new Set(video.topics)],activityIds:[...new Set(video.activityIds)],resourceIds:[...new Set(video.resourceIds)],skillTags:[...new Set(video.skillTags)]};
  });
  return {version:1,checkedAt:input.checkedAt,videos};
 }
 function filter(videos,selection={}){
  const words=normalize(selection.q).trim().split(/\s+/).filter(Boolean);
  return videos.filter(video=>(!selection.grade||selection.grade==='all'||video.grades.includes(selection.grade))&&(!selection.subject||selection.subject==='all'||video.subject===selection.subject)&&(!selection.topic||selection.topic==='all'||video.topics.includes(selection.topic))&&words.every(word=>normalize([video.title,video.channel,video.note,...video.topics,...video.skillTags].join(' ')).includes(word)));
 }
 function related(videos,kind,id,bank,activities=[]){
  if(kind==='activity')return {level:'lesson',videos:videos.filter(video=>video.activityIds.includes(id))};
  if(kind==='resource')return {level:'lesson',videos:videos.filter(video=>video.resourceIds.includes(id))};
  if(kind==='question'){
   const question=bank?.questions?.find(item=>item.id===id);
   if(!question)return {level:'none',videos:[]};
   const path=filter(videos,{grade:question.grade,subject:question.subject});
   const anchorId=question.baseQuestionId||id;
   const exact=path.filter(video=>video.questionIds?.includes(anchorId));
   if(exact.length)return {level:'skill',videos:exact};
   const units=activities.filter(unit=>unit.questionIds?.includes(id)).map(unit=>unit.id);
   return {level:'domain',videos:path.filter(video=>video.activityIds.some(unit=>units.includes(unit)))};
  }
  return {level:'none',videos:[]};
 }
 window.NafsVideoCore={validate,filter,related,normalize};
})();
