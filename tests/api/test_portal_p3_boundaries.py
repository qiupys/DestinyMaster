"""P3 表单/API/账号边界：数据源与上层回调必须单向，禁止复制私货状态。"""
from __future__ import annotations

import unittest
from pathlib import Path

import portal_sources

ROOT = Path(__file__).resolve().parents[2]
BUNDLE = portal_sources.bundle(ROOT)
JS = BUNDLE.text
SHELL = next(segment.text for segment in BUNDLE.segments if segment.path == "web/portal.js")


def module(name: str) -> str:
    return next((segment.text for segment in BUNDLE.segments
                 if segment.path == "web/portal/" + name), "")


class TestP3Boundaries(unittest.TestCase):
    def test_modules_are_loaded_with_concrete_exports(self):
        for name, exportName in (("api.js", "api"), ("forms.js", "forms"), ("account.js", "account")):
            source = module(name)
            self.assertIn("throw new Error(", source)
            self.assertIn("Portal." + exportName + " =", source)
        self.assertIn("Portal.api.profileRequest", JS)

    def test_profile_request_captures_identity_and_gate(self):
        api = module("api.js")
        for needle in ("var profileId = S.profile.id", "token = S.profile.token",
                       "PROFILE_REQUEST_OWNER", "requestGate.isCurrent(ticket)"):
            self.assertIn(needle, api)
        self.assertEqual(JS.count("function profileRequest("), 1)
        self.assertNotIn("PROFILE_REQUEST_OWNER = {}", SHELL)

    def test_forms_only_inject_pair_participant(self):
        forms = module("forms.js")
        for definition in ("function birthFieldsHTML(", "function placeFieldsBind(",
                           "function pairFormParams(", "function dateTimeCollect(",
                           "function segSet(", "function openDateLookup("):
            self.assertIn(definition, forms)
            self.assertEqual(JS.count(definition), 1)
        self.assertIn("onPartner", forms)
        for forbidden in ("new Core.Person", "new Reading", "setPartner(new",
                          "Portal.account", "Portal.reading"):
            self.assertNotIn(forbidden, forms)
        self.assertIn("profileRequest", forms)

    def test_account_uses_named_page_hooks_not_private_profile_state(self):
        account = module("account.js")
        for definition in ("function loadProfileBirth(", "function setProfile(",
                           "function openAuth(", "function requireLogin(",
                           "function applyGate(", "function renderUser(",
                           "function restoreLocal("):
            self.assertIn(definition, account)
            self.assertEqual(JS.count(definition), 1)
        for needle in ("Portal.hooks.requireLogin = requireLogin",
                       "Portal.hooks.rerenderCurrentPage", "Portal.hooks.resetProfileView",
                       "Portal.hooks.closeNavigation"):
            self.assertIn(needle, JS)
        self.assertNotIn("pfState =", account)
        self.assertNotRegex(account, r"\b(?:navigate|renderProfile)\s*\(")


if __name__ == "__main__":
    unittest.main(verbosity=2)
