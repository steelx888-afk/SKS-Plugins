import os
import sys
import tempfile
import subprocess
import json

sys.path.insert(0, os.environ['SKS_QA_SOURCE'] + '/services/agent')
sys.path.insert(0, os.environ['SKS_QA_SOURCE'] + '/services')
from modules.account import lab_vault

with tempfile.TemporaryDirectory(prefix='sks-keychain-home-') as folder:
    os.environ['HOME'] = folder
    os.environ['SKS_HOME'] = folder
    label = lab_vault._label()
    value = {'probe': 'synthetic-native-keychain-check', 'text': 'quotes " and slash \\'}
    try:
        assert lab_vault.load() == {}
        lab_vault.save(value)
        assert lab_vault.load() == value
        assert os.environ['HOME'] == folder
        assert lab_vault._label() == label
        os.environ['SKS_HOME'] = folder + '/other-profile'
        assert lab_vault.load() == {}
        os.environ['SKS_HOME'] = folder
        print(json.dumps({'passed': True, 'roundTrip': True, 'profileIsolation': True, 'homePreserved': True}))
    finally:
        os.environ['SKS_HOME'] = folder
        subprocess.run(['/usr/bin/security', 'delete-generic-password', '-s', lab_vault.identity()['name'] + ' v2', '-a', label], env=lab_vault._credential_env(), capture_output=True, timeout=10)
