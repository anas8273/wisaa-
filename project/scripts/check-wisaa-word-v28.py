"""Word export and Forms import regression. Uses Node and tools/wisaa-forms requirements.
Run python -B scripts/check-wisaa-word-v28.py [student.docx teacher.docx].
Synthetic local fixtures only. This does not operate Microsoft Word or Microsoft Forms.
"""
from base64 import b64encode
from io import BytesIO
import json
from pathlib import Path
import posixpath
import subprocess
import sys
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
import zipfile

from PIL import Image

PROJECT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(PROJECT/'tools'/'wisaa-forms'))
from wisaa_docx import convert
from editor25 import preflight

W='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
WP='{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}'
A='{http://schemas.openxmlformats.org/drawingml/2006/main}'
R='{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'


def verify_doc(path,teacher,images):
    """Parse every XML part, resolve actual relationships and check printed fields."""
    with zipfile.ZipFile(path) as z:
        names=set(z.namelist())
        assert len(names)==len(z.namelist()) and z.testzip() is None
        xml={name:ET.fromstring(z.read(name)) for name in names if name.endswith(('.rels','.xml'))}
        for name,rels in xml.items():
            if not name.endswith('.rels'):
                continue
            parent=posixpath.dirname(posixpath.dirname(name))
            assert len({e.get('Id') for e in rels})==len(rels)
            for rel in rels:
                assert rel.get('TargetMode')!='External'
                target=posixpath.normpath(posixpath.join(parent,rel.get('Target'))).lstrip('/')
                assert target in names,target
        for part in xml.values():
            for c in part.iter(W+'color'):
                assert c.get(W+'val')!='undefined', 'Invalid field ink'
        doc=xml['word/document.xml']
        props=xml['docProps/core.xml']
        assert ('WISAA-ROWS-V1:' in ''.join(props.itertext()))==teacher
        assert ('للمعلم فقط' in ''.join(doc.itertext()))==teacher
        size=doc.find('.//'+W+'pgSz')
        assert (size.get(W+'w'),size.get(W+'h'))==('11906','16838')
        assert doc.find('.//'+W+'bidiVisual') is not None
        assert doc.find('.//'+W+'pgBorders') is not None
        assert len([n for n in names if n.endswith('.odttf')])==4
        assert all(row.find(W+'trPr/'+W+'cantSplit') is not None for row in doc.iter(W+'tr'))
        if teacher:
            assert doc.find('.//'+W+'tblHeader') is not None
        else:
            visible=''.join(doc.itertext())
            assert 'اسم الطالب' in visible and 'الشعبة' in visible
            assert '\u200e___\u00a0/\u00a0\u200e' in visible
        rels={r.get('Id'):r.get('Target') for r in xml['word/_rels/document.xml.rels']}
        pics=list(doc.iter(WP+'docPr'))
        assert len(pics)==len({p.get('id') for p in pics})==images
        assert all(p.get('descr') for p in pics)
        assert len(list(doc.iter(A+'blip')))==images
        for blip in doc.iter(A+'blip'):
            with Image.open(BytesIO(z.read('word/'+rels[blip.get(R+'embed')]))) as im:
                im.verify()
        for cell in doc.iter(W+'tc'):
            if cell.find('./'+W+'p/'+W+'r/'+W+'drawing') is not None:
                assert cell.find('./'+W+'p/'+W+'r/'+W+'drawing') in list(cell.find(W+'p').iter(W+'drawing'))
        footers=[part for name,part in xml.items() if name.startswith('word/footer')]
        assert footers
        for footer in footers:
            fields={r.text.strip() for r in footer.iter(W+'instrText')}
            assert {'PAGE','NUMPAGES'}<=fields


def fixture(tmp):
    program=r"""
    import fs from 'node:fs';
    import assert from 'node:assert/strict';
    import {buildExamKeyDocx as key, buildExamSheetDocx as sheet,extractDocxXmlEntries as entries} from './cloudflare/published81/wisaa/docx-export.mjs';
    const {dir,images}=JSON.parse(fs.readFileSync(0,'utf8'));
    const font=name=>fs.readFileSync('cloudflare/published81/wisaa/visual-assets/fonts/'+name+'.ttf');
    const pair=name=>({regular:font(name+'-400'),bold:font(name+'-700')});
    const questions=[2,3,4,5,6,2,3,4].map((n,i)=>{
      const options=Array.from({length:n},(_,k)=>({id:'choice'+k,text:'البديل التعليمي رقم '+(k+1)}));
      const correctIndex=n-1;
      return {id:'test'+i,type:'mcq',stem:i===5?'Which choice is at the end?':'اختر آخر بديل في السؤال '+(i+1)+'؟',correctIndex,correctOptionId:options[correctIndex].id,options,answerKey:options[correctIndex].id};
    });
    questions[0].points=3;
    questions[2].options.forEach((o,i)=>Object.assign(o,{text:'',media:{type:'image',src:images[i],alt:'رسم '+(i+1)}}));
    questions[3].media={type:'image',src:images[0],alt:'صورة السؤال'};
    const opts={hdr:'saudi',headerLayout:'school',font:'naskh',scoreTableMode:'total',total:17,variant:'أ',language:'ar',digits:'ar',explain:false};
    const data={modelId:'TEST-28',title:'فحص النقل',forms:[{label:'أ',questions}],opts};
    const copy=structuredClone(data);
    const fontAssets={'Noto Naskh Arabic':pair('noto-naskh-arabic'),'Noto Sans':pair('noto-sans-latin')};
    for(const [name,fn] of [['sheet',sheet],['key',key]])
      fs.writeFileSync(dir+'/'+name+'.docx',fn({...data,fontAssets,requireEmbeddedFonts:true}));
    assert.deepEqual(data,copy);
    const xml=entries(key(data))['word/document.xml'].replace(/<[^>]+>/g,'');
    assert.match(xml,/س٦:\s*B/);
    const err=code=>e=>e.status===422 && e.code===code;
    for(const change of [{correctIndex:9},{correctOptionId:'choice0'},{answerKey:'choice0'},{answerKey:'البديل التعليمي رقم 1'}]){
      const changed=structuredClone(data);
      Object.assign(changed.forms[0].questions[0],change);
      for(const inPlaceKey of [false,true]){
        changed.opts.inPlaceKey=inPlaceKey;
        assert.throws(()=>key(changed),err('conflicting_answer_key'));
      }
    }
    const tf={id:'tf',type:'true_false',stem:'العبارة صحيحة.',points:17,answerKey:true,
      options:[{id:'no',text:'خطأ'},{id:'yes',text:'صواب'}],correctOptionId:'yes',correctIndex:1};
    const truth={...data,forms:[{label:'أ',questions:[tf]}]};
    const visible=bytes=>entries(bytes)['word/document.xml'].replace(/<[^>]+>/g,'');
    assert.match(visible(key(truth)),/س١:\s*✓/);
    assert.match(visible(key({...truth,opts:{...opts,inPlaceKey:true}})),/✓\s*\)\s*صواب/);
    tf.answerKey=false;
    assert.throws(()=>key(truth),err('conflicting_answer_key'));
    for(const fn of [key,sheet]) {
      assert.throws(()=>fn({...data,opts:{...opts,total:3}}),err('total_points_mismatch'));
      const full=structuredClone(data);
      full.forms[0].questions.forEach(q=>q.points=1);
      assert.throws(()=>fn(full),err('total_points_mismatch'));
    }
    """
    images=[]
    for color in ('red','blue','green','yellow'):
        buf=BytesIO()
        Image.new('RGB',(96,64),color).save(buf,format='PNG')
        images.append('data:image/png;base64,'+b64encode(buf.getvalue()).decode('ascii'))
    subprocess.run(['node','--input-type=module','-e',program],input=json.dumps(dict(dir=str(tmp),images=images)),
                   cwd=PROJECT,check=True,text=True)
    return tmp/'sheet.docx',tmp/'key.docx'


def check_pair(student,key):
    verify_doc(student,False,5)
    verify_doc(key,True,0)
    return preflight(convert(student,key))


def reject_edited_choices(student,key):
    # Exercise the fifth row of the split table. An extra allowed row must
    # not cause a duplicated label or an edited answer to be accepted.
    for old,new,error in [('>هـ<','>د<','ترتيب رموز الخيارات'),
                          ('>البديل التعليمي رقم ٥<','>بديل معدّل<','حرف الإجابة')]:
        edited=student.with_name('edited.docx')
        with zipfile.ZipFile(student) as src,zipfile.ZipFile(edited,'w') as dst:
            for name in src.namelist():
                content=src.read(name)
                if name=='word/document.xml':
                    assert old.encode() in content
                    content=content.replace(old.encode(),new.encode(),1)
                dst.writestr(name,content)
        try:
            convert(edited,key)
        except ValueError as exc:
            assert error in str(exc),exc
        else:
            raise AssertionError('Modified choice was accepted')


if __name__=='__main__':
    if not __debug__:
        raise SystemExit('Run without -O')
    with TemporaryDirectory() as temp:
        pair=fixture(Path(temp))
        data=check_pair(*pair)
        reject_edited_choices(*pair)
        qs=data['questions']
        assert data['totalPoints']==17 and [q['points'] for q in qs]==[3]+[2]*7
        assert [q['key'] for q in qs]==[1,2,3,4,5,1,2,3]
        assert [len(q['options']) for q in qs]==[2,3,4,5,6,2,3,4]
        assert [i for i,q in enumerate(qs,1) if 'image' in q]==[3,4]
        print('PASS 8 items, 2–6 choices, mixed scripts, images, allocated marks, conflicting keys and OOXML structure')
    if len(sys.argv)==3:
        science=check_pair(*map(Path,sys.argv[1:]))
        qs=science['questions']
        assert science['totalPoints']==10 and [q['points'] for q in qs]==[1]*10
        assert [q['key'] for q in qs]==[1,2,3,0,2,1,0,3,0,1]
        assert [len(q['options']) for q in qs]==[4]*10
        assert [i for i,q in enumerate(qs,1) if 'image' in q]==[2,5]
        print('PASS V28 science, 10/10 keys, 40 options, 2 illustrated questions, embedded fonts')
