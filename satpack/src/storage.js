import "@dha-team/arbundles/bundle";
import { PublicKey } from "@solana/web3.js";
async function upload(wallet, data, type) {
  const signer = {
    signatureType: 4,
    ownerLength: 32,
    signatureLength: 64,
    publicKey: new PublicKey(wallet.publicKey.toString()).toBuffer(),
    async sign(bytes) {
      const result = await wallet.signMessage(
        Buffer.from(Buffer.from(bytes).toString("hex")),
        "utf8",
      );
      const signed = Array.isArray(result) ? result[0] : result;
      return signed.signature || signed;
    },
  };
  const { createData } = globalThis.arbundles;
  const item = createData(data, signer, {
    tags: [
      { name: "Content-Type", value: type },
      { name: "App-Name", value: "BitPack" },
    ],
  });
  await item.sign(signer);
  const r = await fetch("https://turbo.ardrive.io/tx/solana", {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: item.getRaw(),
    signal: AbortSignal.timeout(40000),
  });
  if (!r.ok)
    throw Error(
      "Arweave upload returned HTTP " +
        r.status +
        ". Retry or use existing metadata.",
    );
  const receipt = await r.json();
  if (receipt.id !== item.id)
    throw Error("Storage receipt did not match the signed file.");
  return "https://arweave.net/" + item.id;
}
export async function publish(wallet, draft, art, progress) {
  if (!wallet.signMessage)
    throw Error(
      "This wallet cannot sign storage messages. Use existing metadata or another wallet.",
    );
  progress("Confirm the artwork storage message in your wallet.");
  const image = await upload(
    wallet,
    new Uint8Array(await art.arrayBuffer()),
    art.type,
  );
  const metadata = {
    name: draft.name,
    symbol: draft.symbol,
    description: draft.description,
    image,
    showName: true,
    createdOn: location.origin + location.pathname,
    website: draft.website || undefined,
    twitter: draft.x || undefined,
    telegram: draft.telegram || undefined,
  };
  progress("Confirm the metadata storage message in your wallet.");
  return await upload(
    wallet,
    new TextEncoder().encode(JSON.stringify(metadata)),
    "application/json",
  );
}
