import unittest
from unittest.mock import patch


class Tools(unittest.TestCase):
    def test_exhausted(self):
        import tools_ai
        with patch.object(tools_ai,'get_limits',return_value={'groups':[
                {'source':'codex','rows':[['Codex','5h',60,None],['Codex','weekly',0,None]]}]}):
            self.assertEqual(tools_ai.get_available_models(),[])
            self.assertEqual(len(tools_ai.get_model_limits('codex')),2)

    def test_blocked_not_available(self):
        import tools_ai
        with patch.object(tools_ai,'get_limits',return_value={'groups':[
                {'source':'codex','blocked':True,'rows':[['Codex','5h',1,None]]}]}):
            self.assertEqual(tools_ai.get_available_models(),[])

    def test_age(self):
        import tools_ai
        with patch.object(tools_ai,'read',return_value={'ts':1000,'groups':[{'rows':[['C','5h',10,None]]}]}), \
             patch.object(tools_ai.time,'time',return_value=1100):
            s=tools_ai.get_limits()
        self.assertEqual((s['age_seconds'],s['stale_after']),(100,120))
