import os,tempfile,unittest,json,io,base64
from pathlib import Path
from unittest.mock import patch
import app
class Tests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.old=app.DB;app.DB=Path(self.tmp.name)/'test.sqlite3';app.init();self.a='a'*64;self.b='b'*64
 def tearDown(self):app.DB=self.old;self.tmp.cleanup()
 def call(self,path,data=None,visitor=None,token=''):
  raw=json.dumps(data or {}).encode();status=[];env={'PATH_INFO':path,'REQUEST_METHOD':'POST' if data is not None else 'GET','CONTENT_TYPE':'application/json','CONTENT_LENGTH':str(len(raw)),'wsgi.input':io.BytesIO(raw),'HTTP_X_MITRA_VISITOR':visitor or self.a,'HTTP_X_MITRA_ADMIN':token};out=b''.join(app.application(env,lambda s,h:status.append(int(s.split()[0]))));return status[0],json.loads(out) if path.startswith('/api/') or path=='/health' else out
 def test_pages(self):
  for path in ('/','/admin','/app.js','/admin.js','/style.css'):self.assertEqual(self.call(path)[0],200)
 def test_private_by_default(self):
  with patch.object(app,'complete',return_value='Test answer'):
   self.assertEqual(self.call('/api/chat',{'message':'Private question'})[0],200)
   self.assertEqual(self.call('/api/chat',{'message':'Shared question','share':True})[0],200)
  with patch.object(app,'ADMIN','x'*32):
   self.assertEqual(self.call('/api/admin/dashboard',{},token='wrong')[0],401)
   logs=self.call('/api/admin/dashboard',{},token='x'*32)[1]['logs'];self.assertEqual(len(logs),1);self.assertEqual(logs[0]['question'],'Shared question')
 def test_correction(self):
  self.assertEqual(self.call('/api/feedback',{'question':'Python loops','correction':'Use for loops'})[0],400)
  self.assertEqual(self.call('/api/feedback',{'question':'Python loops','correction':'Use for loops','consent':True})[0],200)
  self.assertEqual(app.examples('Python loops'),'')
  with patch.object(app,'ADMIN','x'*32):
   f=self.call('/api/admin/dashboard',{},token='x'*32)[1]['feedback'][0];self.call('/api/admin/review',{'id':f['id'],'approve':True},token='x'*32);self.assertIn('Use for loops',app.examples('Python loops'));self.assertEqual(len(self.call('/api/admin/export',{},token='x'*32)[1]['examples']),1)
 def test_proposal(self):
  r=self.call('/api/chat',{'message':'/task Study Python'})[1];self.assertEqual(r['proposal'],{'kind':'task','value':'Study Python'});self.assertIn('Nothing has changed',r['answer'])
 def test_isolation_and_delete(self):
  with app.db() as c:c.execute('INSERT INTO docs VALUES(?,?,?,?,?)',('doc',app.hashlib.sha256(self.a.encode()).hexdigest(),'notes.pdf',json.dumps([[1,'Private facts']]),app.time.time()))
  self.assertEqual(len(self.call('/api/docs',{})[1]['docs']),1);self.assertEqual(self.call('/api/docs',{},visitor=self.b)[1]['docs'],[])
  self.call('/api/pdf/delete',{'id':'doc'},visitor=self.b);self.assertEqual(len(self.call('/api/docs',{})[1]['docs']),1)
  self.call('/api/forget',{});self.assertEqual(self.call('/api/docs',{})[1]['docs'],[])
 def test_pdf_rejection(self):self.assertEqual(self.call('/api/pdf',{'name':'bad.pdf','pdf':base64.b64encode(b'not a PDF').decode()})[0],400)
 def test_media_disabled(self):
  with patch.object(app,'MEDIA',False):self.assertEqual(self.call('/api/image',{'prompt':'A cat','consent':True})[0],503)
 def test_signature(self):
  with patch.object(app,'PROVIDER','ollama'),patch.object(app,'request_json',return_value={'message':{'content':'Hello'}}):self.assertTrue(app.complete([]).endswith(app.SIGNATURE))
 def test_limit(self):
  with patch.object(app,'LIMIT',1),patch.object(app,'complete',return_value='Answer'):
   self.assertEqual(self.call('/api/chat',{'message':'one'})[0],200);self.assertEqual(self.call('/api/chat',{'message':'two'},visitor=self.b)[0],429)
 def test_deep_work_and_memory(self):
  with patch.object(app,'complete',side_effect=['draft','reviewed']) as model:
   status,res=self.call('/api/chat',{'message':'Review my project','mode':'deep','memory':'Earlier correction: test first'})
   self.assertEqual(status,200);self.assertEqual(res['answer'],'reviewed');self.assertEqual(model.call_count,2);self.assertIn('Earlier correction: test first',model.call_args_list[0].args[0][0]['content'])
if __name__=='__main__':unittest.main()
