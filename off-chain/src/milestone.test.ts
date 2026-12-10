import { MeshWallet } from "@meshsdk/core";
import { TxEmulator } from "@meshsdk/tx-emulator";
import { expect, it } from "vitest";
import { hasBundledBlueprint } from "./contract.js";
import { MilestoneContract } from "./milestone.js";

async function testWallet() {
  const wallet = new MeshWallet({ networkId: 0, key: { type: "mnemonic", words: MeshWallet.brew() } });
  await wallet.init();
  return wallet;
}

it.skipIf(!hasBundledBlueprint())("locks and releases a milestone on a local ledger", async () => {
  const ledger = await TxEmulator.create({ validator: "scalus", network: "preprod" });
  const wallet = await testWallet();
  const [client, first, second] = await Promise.all([
    wallet.getChangeAddress(),
    testWallet().then((recipient) => recipient.getChangeAddress()),
    testWallet().then((recipient) => recipient.getChangeAddress()),
  ]);
  ledger.fund(client, { lovelace: 250_000_000n });
  ledger.fund(client, { lovelace: 10_000_000n });
  const contract = new MilestoneContract(ledger, "preprod");

  const { transaction: deposit, reference } = await contract.fund(wallet, client, first, second);
  await deposit.sign();
  await deposit.submit();
  expect(await ledger.fetchAddressUTxOs(contract.address)).toHaveLength(1);
  await expect(contract.release(wallet, reference, client, second, first)).rejects.toThrow("condiciones del depósito");

  const release = await contract.release(wallet, reference, client, first, second);
  await release.sign();
  await release.submit();
  expect(await ledger.fetchAddressUTxOs(contract.address)).toHaveLength(0);
  expect((await ledger.fetchAddressUTxOs(first))[0]?.output.amount).toContainEqual({ unit: "lovelace", quantity: "70000000" });
  expect((await ledger.fetchAddressUTxOs(second))[0]?.output.amount).toContainEqual({ unit: "lovelace", quantity: "30000000" });
}, 30_000);
