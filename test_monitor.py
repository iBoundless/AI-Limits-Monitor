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
        rows=m.parse('codex',{'accountId':'SECRET','rateLimits':{'primary':{'usedPercent':100,'windowDurationMins':300,'resetsAt':1800000000}}})
        self.assertEqual(rows,[('Codex','5h',0,'2027-01-15T08:00:00Z')])

    def test_codex_blocked(self):
        self.assertTrue(m.blocked('codex',{'ordinaryUsageAllowed':False,'rateLimits':{}}))
        self.assertTrue(m.blocked('codex',{'rateLimits':{'rateLimitReachedType':'rate_limit_reached'}}))
        self.assertFalse(m.blocked('codex',{'ordinaryUsageAllowed':True,'rateLimits':{'rateLimitReachedType':None}}))

    def test_interval(self):
        low={'groups':[{'rows':[['Codex','5h',15,None]]}]}
        high={'groups':[{'rows':[['Codex','5h',60,None]]}]}
        self.assertEqual(m.interval(low),60)
        self.assertEqual(m.interval(high),300)
        self.assertEqual(m.interval({}),300)

    def test_force_throttle(self):
        self.assertTrue(m.reuse({'ts':1000},1020,force=True))
        self.assertFalse(m.reuse({'ts':1000},1040,force=True))
        self.assertTrue(m.reuse({'ts':1000,'groups':[{'rows':[['C','5h',60,None]]}],'extra':{}},1200,force=False))
        self.assertFalse(m.reuse({'ts':1000,'groups':[{'rows':[['C','5h',10,None]]}],'extra':{}},1070,force=False))
        self.assertFalse(m.reuse(None,1000,force=False))

    def test_claude(self):
        from native import claude_rows
        from datetime import datetime, timezone
        now=datetime(2026,12,31,22,tzinfo=timezone.utc)
        self.assertEqual(claude_rows('Current session 0% used Current week (all models) 20% used Resets Jan 2, 9am (UTC) Current week (Sonnet) 4% used',now),
                         [('Claude','5h',100,None),('Claude','weekly',80,'2027-01-02T09:00:00Z')])
        self.assertEqual(claude_rows('Loading usage data... Nothing over 10%',now),[])
