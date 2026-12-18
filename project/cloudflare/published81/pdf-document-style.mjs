// One print typography system for every generated Nafes document. It is
// inserted into the pinned export asset by the hash/AST-guarded build patch.
// Source worksheet facsimiles keep their original page artwork and typography.
export const DOCUMENT_STYLE = `
/* Nafes unified A4 document typography, 2026-11-07. */
html body .nafs-pdf-content{font-family:'Nafs UI',Nafs,Tahoma,Arial,sans-serif!important;font-size:17px!important;line-height:1.85!important;color:#173e43}
.nafs-pdf-content :where(main,article,section,div,span,summary,a,b,strong,table,td,th,p,li,dt,dd,h1,h2,h3,h4,small,figcaption){font-family:'Nafs UI',Nafs,Tahoma,Arial,sans-serif!important}
.nafs-pdf-content :where(p,li,dt,dd){font-size:17px!important;line-height:1.85!important}
.nafs-pdf-content :where(td,th){font-size:15.5px!important;line-height:1.8!important;padding:10px 12px!important;overflow-wrap:anywhere;word-break:normal}
.nafs-pdf-content :where(p,li,td,th) :where(span,small){font-size:inherit!important;line-height:inherit!important}
.nafs-pdf-content :where(small,figcaption,.report-note,.rem-document-footer,.rem-working-label,.weekly-completion,.weekly-skill-tags>span,.plan-note-text){font-size:14px!important;line-height:1.8!important}
.nafs-pdf-content :where(h1){font-size:26px!important;line-height:1.6!important;margin:0 0 18px!important}
.nafs-pdf-content :where(h2){font-size:22px!important;line-height:1.65!important;margin:22px 0 12px!important}
.nafs-pdf-content :where(h3){font-size:19px!important;line-height:1.7!important;margin:14px 0 9px!important}
.nafs-pdf-content :where(h4){font-size:17px!important;line-height:1.75!important;margin:12px 0 8px!important}
.nafs-pdf-content :where(p){margin:9px 0!important}
.nafs-pdf-content :where(li){margin:8px 0!important}
.nafs-pdf-content :where(h1,h2,h3,h4){font-weight:700!important;color:#155f67;overflow-wrap:anywhere}
.nafs-pdf-content .rem-export-document,.nafs-pdf-content .improve-print-sheet,.nafs-pdf-content .nafs-weekly-document{font-size:17px!important;line-height:1.85!important}
.nafs-pdf-content .rem-export-document{min-height:0!important;margin:0!important;padding:0!important}
.nafs-pdf-content .rem-document-header .eyebrow{letter-spacing:normal!important}
.nafs-pdf-content .rem-learner-needs ul{list-style:none;padding:0}
.nafs-pdf-content .rem-sequence,.nafs-pdf-content .rem-learner-needs{grid-template-columns:minmax(0,1fr)!important}
.nafs-pdf-content .rem-print-brand,.nafs-pdf-content .report-brand,.nafs-pdf-content .summary-school>b,.nafs-pdf-content .summary-school>span,.nafs-pdf-content .summary-moe,.nafs-pdf-content .summary-product,.nafs-pdf-content .summary-footnote,.nafs-pdf-content .improve-print-accounts{display:none!important}
.nafs-pdf-content .report-summary-page{font-size:17px!important;border:0!important;gap:14px!important}
.nafs-pdf-content .summary-school strong,.nafs-pdf-content .summary-title>div>span,.nafs-pdf-content .summary-scope,.nafs-pdf-content .summary-scope b,.nafs-pdf-content .summary-scope span,.nafs-pdf-content .summary-metrics>div>span,.nafs-pdf-content .summary-metrics>div>small,.nafs-pdf-content .summary-band>div:first-child,.nafs-pdf-content .summary-section-heading span,.nafs-pdf-content .summary-signatures,.nafs-pdf-content .summary-skill-bar b,.nafs-pdf-content .summary-followup>b span{font-size:14px!important;line-height:1.8!important}
.nafs-pdf-content .summary-metrics strong span{font-size:inherit!important}
/* The measured A4 frame and its canvas clone both need the report layout.
   Keep the four metrics together even when later report sections continue. */
.nafs-pdf-content .report-summary-page{display:flex;flex-direction:column;direction:rtl}
.nafs-pdf-content .summary-identity{display:flex;align-items:center;border-bottom:1px solid #d9e7e5}
.nafs-pdf-content .summary-school{display:flex;flex-direction:column;min-width:0}
.nafs-pdf-content .summary-title,.nafs-pdf-content .summary-charts{display:flex;flex-flow:row nowrap;align-items:flex-start;gap:18px}
.nafs-pdf-content .summary-title>div:first-child,.nafs-pdf-content .summary-charts>section{flex:1 1 0;min-width:0}
.nafs-pdf-content .summary-title>.summary-scope{display:flex;flex:0 1 190px;flex-direction:column;gap:4px;border-inline-start:2px solid #19826a;padding-inline-start:14px}
.nafs-pdf-content .summary-metrics{display:flex;flex-flow:row nowrap;align-items:stretch;background:#f2f8f6;border:1px solid #d9e7e5;border-radius:7px;padding:12px 0;break-inside:avoid}
.nafs-pdf-content .summary-metrics>div{display:flex;flex:1 1 0;flex-direction:column;min-width:0;text-align:center;padding:0 5px}
.nafs-pdf-content .summary-metrics>div+div{border-inline-start:1px solid #c4d8d3}
.nafs-pdf-content .summary-metrics>div>strong{display:block;font-size:25px;line-height:1.6;color:#15445a}
.nafs-pdf-content .summary-completion,.nafs-pdf-content .summary-section-heading,.nafs-pdf-content .summary-skill-bar{display:flex;align-items:center;gap:8px}
.nafs-pdf-content .summary-completion svg{width:95px;flex-shrink:0}
.nafs-pdf-content .summary-section-heading{justify-content:space-between}
.nafs-pdf-content .rem-student-line,.nafs-pdf-content .rem-worksheet-options>div,.nafs-pdf-content .exam-options{font-size:17px!important;line-height:1.85!important}
.nafs-pdf-content .exam-question h2,.nafs-pdf-content .rem-worksheet-question h3,.nafs-pdf-content .skill-export-question h3{font-size:22px!important;line-height:1.7!important;margin:0 0 12px!important}
.nafs-pdf-content .rem-worksheet-question h3{display:block!important}
.nafs-pdf-content .rem-worksheet-question .rem-question-number{display:inline-grid!important;vertical-align:middle;margin-inline-end:10px;margin-top:0!important}
.nafs-pdf-content .exam-option-label,.nafs-pdf-content .exam-option-text,.nafs-pdf-content .rem-worksheet-options>div :where(b,strong,span),.nafs-pdf-content .skill-export-options,.nafs-pdf-content .skill-export-options li{font-size:17px!important;line-height:1.85!important}
.nafs-pdf-content .exam-options>div,.nafs-pdf-content .rem-worksheet-options>div{padding:8px 10px!important;min-width:0;overflow-wrap:break-word}
.nafs-pdf-content .exam-options .exam-option-label{flex:0 0 24px!important;min-width:24px!important}
.nafs-pdf-content .skill-export-document{width:100%!important;max-width:100%!important;padding:0!important;font-size:17px!important;line-height:1.85!important}
.nafs-pdf-content .skill-export-answer,.nafs-pdf-content .skill-export-identity{font-size:17px!important;line-height:1.85!important}
.nafs-pdf-content .exam-note,.nafs-pdf-content .skill-export-note,.nafs-pdf-content .skill-export-writing,.nafs-pdf-content .skill-export-link,.nafs-pdf-content .skill-export-counts,.nafs-pdf-content .skill-export-eyebrow,.nafs-pdf-content .skill-export-footer,.nafs-pdf-content .summary-method,.nafs-pdf-content .summary-range,.nafs-pdf-content .summary-empty{font-size:14px!important;line-height:1.8!important}
.nafs-pdf-content .rem-worksheet-question,.nafs-pdf-content .exam-question{padding-top:16px!important;padding-bottom:16px!important}
.nafs-pdf-content .rem-sequence>article,.nafs-pdf-content .rem-learner-needs>article,.nafs-pdf-content .rem-print-skills>article{padding:16px 18px!important}
.nafs-pdf-content .rem-sequence small,.nafs-pdf-content .rem-learner-needs li>span{font-size:14px!important;line-height:1.8!important}
#nafsPdfPages .nafs-pdf-footer a,#nafsPdfPages .nafs-pdf-footer span{font-size:14px!important;line-height:1.5!important}
html body .nafs-pdf-page[data-paper-continuation]{padding-top:36px!important}
#nafsPdfPages .nafs-pdf-page[data-paper-continuation] .nafs-pdf-topline{display:none!important}
#nafsPdfPages .nafs-pdf-page[data-paper-low-ink] :is(.nafs-pdf-topline,.nafs-pdf-footer){background:#fff!important;color:#222!important;border-top-color:#888!important}
#nafsPdfPages .nafs-pdf-page[data-paper-low-ink] .nafs-pdf-footer a{color:#222!important}
#nafsPdfPages .nafs-pdf-page[data-paper-low-ink] .nafs-pdf-social a:before{color:#666}
`;
