import unittest
from unittest.mock import patch


class Tools(unittest.TestCase):
    def test_exhausted(self):
        import tools_ai
        with patch.object(tools_ai,'get_limits',return_value={'groups':[
                {'source':'codex','rows':[['Codex','5h',60,None],['Codex','weekly',0,None]]}]}):
            self.assertEqual(tools_ai.get_available_models(),[])
            self.assertEqual(len(tools_ai.get_model_limits('codex')),2)
