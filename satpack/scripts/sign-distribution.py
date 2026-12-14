"""Sign only Pump WBTC distributions with the local BitPack issuance wallet."""
import base64
import importlib.util
import json
import os
import sys
from pathlib import Path
from solders.message import from_bytes_versioned
from solders.pubkey import Pubkey

def require(value):
    if not value:
        raise ValueError("Unexpected distribution message")

pk = Pubkey.from_string
payer = pk("Ew8ncHzxtNgtp64jgoDMpGsthGk8ffg9NrQaoyDGJt6x")
pump = pk("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P")
swap = pk("pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA")
fees = pk("pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ")
wbtc = pk("3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh")
token = pk("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")
associated = pk("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL")
compute = pk("ComputeBudget111111111111111111111111111111")
req = json.load(sys.stdin)
mint, uid = pk(req["mint"]), req["id"]
require(uid.isascii() and uid.isdigit() and len(uid) <= 20)
config = Pubkey.find_program_address([b"sharing-config", bytes(mint)], fees)[0]
owner = Pubkey.find_program_address([b"social-fee-pda", uid.encode(), bytes([2])], fees)[0]
dest = Pubkey.find_program_address([bytes(owner), bytes(token), bytes(wbtc)], associated)[0]
raw = base64.b64decode(req["message"], validate=True)
msg = from_bytes_versioned(raw)
require(msg.account_keys[0] == payer and msg.header.num_required_signatures == 1 and not msg.address_table_lookups)
require(2 <= len(msg.instructions) <= 5)
for i, ix in enumerate(msg.instructions):
    pid = msg.account_keys[ix.program_id_index]
    data = bytes(ix.data)
    accounts = [msg.account_keys[k] for k in ix.accounts]
    if i == 0:
        require(pid == compute and data == b"\x02" + (900000).to_bytes(4, "little") and not accounts)
    elif i == len(msg.instructions) - 1:
        require(pid == pump and data == bytes.fromhex("ffcb134ff444089f01") and len(accounts) == 14)
        require(accounts[:2] == [payer, mint] and accounts[3] == config and accounts[9:] == [wbtc, token, associated, owner, dest])
    elif data == bytes.fromhex("20f6bf3408c949ba"):
        require(pid in (pump, swap) and accounts[0] == payer and accounts[3:5] == [wbtc, token])
        if pid == pump:
            require(accounts[2] == mint)
    else:
        require(pid == swap and data == bytes.fromhex("01214eb921432c5c") and accounts[:3] == [payer, wbtc, token] and accounts[5] == config)

file = Path(os.environ["LOCALAPPDATA"]) / "BitPack" / "IssuerWallet" / "issuer_wallet.py"
spec = importlib.util.spec_from_file_location("bitpack_issuer", file)
issuer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(issuer)
wallet = issuer.restore()
require(wallet.pubkey() == payer)
print(base64.b64encode(bytes(wallet.sign_message(raw))).decode("ascii"))
