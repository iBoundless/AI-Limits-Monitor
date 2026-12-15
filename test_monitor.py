import unittest
import monitor as m


class LiveTests(unittest.TestCase):
    def test_models(self):
        self.assertEqual(m.inventory({'data':[dict(providerID='local',name='LLM',enabled=True,settings='SECRET'),
                                             dict(providerID='local',name='old',enabled=False)]}),{'local':['LLM']})

    def test_fraction_no_reset(self):
        rows=m.parse('agy',{'command':{'data':{'groups':[{'name':'Gemini Models','buckets':[{'window':'5h','remaining_fraction':1}]}]}}})
        self.assertEqual(rows,[('Gemini Models','5h',100,None)])

    def test_private(self):
        rows=m.parse('codex',[{'usage':{'accountEmail':'SECRET','primary':{'usedPercent':100,'windowMinutes':300}}}])
        self.assertEqual(rows,[('Codex','5h',0,None)])
