import importlib.util
import pathlib
import unittest
import copy

ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('matcher',ROOT/'services/product-matching/compare_images.py')
matcher=importlib.util.module_from_spec(spec);spec.loader.exec_module(matcher)

def identity(title,models,attrs):
 return {'title':title,'brand':'aoc','models':models,'explicit_models':models[:1],'attributes':attrs}

def compare(a,b,conflicts=None):
 return matcher.compare_offer({'expected':a,'actual':b,'baseline':{'score':0,'proof':False,'reasons':[],'conflicts':conflicts or [],'unknown':[],'method':'candidate'},'title_threshold':.78,'visual_threshold':.97})

class Matching(unittest.TestCase):
 def test_real_aoc_case_accepts_same_sku_with_mislabeled_units_and_equivalent_voltage(self):
  a=identity('aoc smart tv 43 polegadas full hd led roku tv 43s5155 78g',['43s5155 78g','audio3'],{'size':['109in'],'voltage':['110','240'],'color':['preto']})
  b=identity('smart tv aoc led 43 full hd wi fi roku tv sem bordas',['43s5155 78g','led43'],{'size':['43in'],'voltage':['127','220'],'color':['cinza']})
  result=compare(a,b,['Variante divergente: size','Variante divergente: voltage','Variante divergente: color'])
  self.assertTrue(result['proof']);self.assertEqual(result['fuzzy']['library'],'RapidFuzz');self.assertEqual(result['conflicts'],[])
  self.assertEqual(result['normalized_attributes'][0]['size'],['43in'])
 def test_different_tv_size_and_different_model_are_blocked(self):
  a=identity('smart tv aoc 43 polegadas 43s5155',['43s5155'],{'size':['43in']})
  for b in [identity('smart tv aoc 32 polegadas 32s5155',['32s5155'],{'size':['32in']}),identity('smart tv aoc 43 polegadas 43s5195',['43s5195'],{'size':['43in']})]:
   self.assertFalse(compare(a,b)['proof'])
 def test_same_watch_case_and_display_diagonal_do_not_conflict(self):
  a=identity('apple watch series 10 gps caixa 46 mm pulseira ameixa',['mwwv3am a'],{'size':['46mm'],'version':['gps'],'color':['rosa']})
  a['brand']='apple';b=copy.deepcopy(a);b['attributes']['size']=['1.81in','46mm']
  self.assertTrue(compare(a,b,['Variante divergente: size'])['proof'])
  b['attributes']['version']=['cellular','gps'];self.assertFalse(compare(a,b)['proof'])
  b=copy.deepcopy(a);b['title']=b['title'].replace('series 10','series 11');self.assertFalse(compare(a,b)['proof'])
 def test_voltage_storage_and_phone_color_remain_hard_conflicts(self):
  a=identity('samsung galaxy s25 256gb preto',['sms931b'],{'storage':['256gb'],'color':['preto'],'voltage':['127']});a['brand']='samsung'
  for field,value in [('storage',['128gb']),('color',['azul']),('voltage',['220'])]:
   b=copy.deepcopy(a);b['attributes'][field]=value;self.assertFalse(compare(a,b)['proof'],field)
 def test_silver_synonyms_and_short_identical_model_are_not_conflicts(self):
  a=identity('acer aspire 5 notebook 15 6 amd ryzen 5 512gb ssd 16gb',['aspire 5','ryzen5'],{'color':['prata'],'storage':['512gb'],'ram':['16gb']});a['brand']='acer'
  b=copy.deepcopy(a);b['title']='notebook acer aspire 5 ryzen 5 5500u 16gb ram 512gb ssd nvme';b['attributes']['color']=['prateado']
  self.assertTrue(compare(a,b,['Variante divergente: color'])['proof'])
  a=identity('a18 pro max s5 edition celular 128gb 16gb ram laranja',['a18'],{'storage':['128gb'],'ram':['16gb']});b=copy.deepcopy(a)
  self.assertTrue(compare(a,b,['Códigos/modelos informados no anúncio são diferentes'])['proof'])
  b['title']=b['title'].replace('laranja','branco');self.assertFalse(compare(a,b)['proof'])
 def test_real_heydar_port_count_is_not_a_model_and_other_case_is_not_accepted(self):
  a=identity('gabinete gamer liketec heydar dark mid tower atx lateral e frontal em vidro temperado sem fan preto lc cb heydar 2084',['lc cb heydar 2084'],{'color':['preto']});a['brand']='liketec'
  b=identity('gabinete gamer liketec aquario heydar dark mid tower usb 1 0x2 vidro panoramico',['1 0x2'],{'color':['preto']});b['brand']='liketec';a['explicit_models']=[]
  self.assertTrue(compare(a,b,['Códigos/modelos informados no anúncio são diferentes'])['proof'])
  b['title']=b['title'].replace('heydar','kingdom');self.assertFalse(compare(a,b)['proof'])
  b['models']=['lc at empire 2091'];b['explicit_models']=b['models'];b['title']=b['title'].replace('kingdom','empire');self.assertFalse(compare(a,b)['proof'])
 def test_rapidfuzz_accepts_reordered_descriptions_but_not_other_brand(self):
  a=identity('cafeteira expresso tres passione eletrica capsulas cafe','passione'.split(),{'voltage':['127'],'color':['preto']});a['brand']='tres coracoes'
  b=copy.deepcopy(a);b['title']='tres cafe cafeteira passione capsulas expresso'
  self.assertTrue(compare(a,b)['proof']);b['brand']='philco';self.assertFalse(compare(a,b,['Divergência de brand'])['proof'])

if __name__=='__main__':unittest.main()
