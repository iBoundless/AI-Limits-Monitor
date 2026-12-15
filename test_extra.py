import unittest


class AdapterTests(unittest.TestCase):
    def test_balance(self):
        from extra import decode
        self.assertEqual(decode('deepseek',{'balance_infos':[dict(currency='USD',total_balance='0.00')]}),{'USD':0.0})

    def test_no_quota(self):
        from extra import decode
        self.assertFalse(decode('kimi-code-plan-global',{}))
        self.assertFalse(decode('zai-coding-plan',{'success':False,'code':500}))

    def test_crossing(self):
        from extra import crossing
        self.assertEqual(crossing(21,4),5)
        self.assertIsNone(crossing(4,3))
        self.assertEqual(crossing(0,80),'reset')

    def test_forecast(self):
        from extra import forecast
        self.assertEqual(forecast([(0,50),(3600,40)],20000),4)
        self.assertIsNone(forecast([(0,50),(3600,40)],10000))
        self.assertIsNone(forecast([(0,50),(3600,60)],20000))

    def test_bot_acl(self):
        from telegram_optional import authorized
        self.assertFalse(authorized({'chat':{'id':10,'type':'group'}},10))
        self.assertFalse(authorized({'chat':{'id':11,'type':'private'}},10))
        self.assertTrue(authorized({'chat':{'id':10,'type':'private'},'from':{'id':10}},10))
