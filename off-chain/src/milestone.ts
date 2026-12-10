import {
  deserializeAddress,
  guard,
  mConStr0,
  mPubKeyAddress,
  output,
  outputOf,
  resolveDataHash,
  spend,
  TxBuilder,
  type IFetcher,
  type ISubmitter,
  type NetworkInput,
  type TxWallet,
} from "@meshsdk/core";

import { bundledBlueprint, findValidator } from "./contract.js";

export const firstShare = 70_000_000n;
export const secondShare = 30_000_000n;
const total = firstShare + secondShare;

function paymentAddress(address: string) {
  const credentials = deserializeAddress(address);
  if (!credentials.pubKeyHash) throw new Error("Se necesita una dirección de pago de una billetera.");
  return credentials;
}

export function milestoneDatum(client: string, first: string, second: string) {
  const customer = paymentAddress(client);
  const recipients = [paymentAddress(first), paymentAddress(second)];
  if (new Set([customer.pubKeyHash, ...recipients.map(({ pubKeyHash }) => pubKeyHash)]).size !== 3) {
    throw new Error("Usá tres claves de pago distintas para el cliente y los dos colaboradores.");
  }
  const [firstRecipient, secondRecipient] = recipients.map((recipient) =>
    mPubKeyAddress(recipient.pubKeyHash, recipient.stakeCredentialHash || recipient.stakeScriptCredentialHash,
      Boolean(recipient.stakeScriptCredentialHash)),
  );
  return mConStr0([customer.pubKeyHash, firstRecipient, firstShare, secondRecipient, secondShare]);
}

type MilestoneProvider = IFetcher & ISubmitter;

export class MilestoneContract {
  private readonly builder: TxBuilder;
  private readonly script: { code: string; version: "V3" };
  readonly address: string;

  constructor(private readonly provider: MilestoneProvider, network: NetworkInput) {
    if (!bundledBlueprint) throw new Error("Compilá primero el contrato Aiken.");
    this.builder = new TxBuilder({ provider, network });
    this.script = { code: findValidator(bundledBlueprint, "escrow.spend"), version: "V3" };
    this.address = this.builder.scriptAddress(this.script);
  }

  async fund(wallet: TxWallet, client: string, first: string, second: string) {
    const transaction = await this.builder.build([
      output({
        address: this.address,
        value: { lovelace: total },
        datum: { type: "inline", data: milestoneDatum(client, first, second) },
        label: "milestone",
      }),
    ], { payer: wallet });
    const { txHash, outputIndex } = outputOf(transaction, "milestone");
    return { transaction, reference: `${txHash}#${outputIndex}` };
  }

  async release(wallet: TxWallet, reference: string, client: string, first: string, second: string) {
    const parsed = /^([a-f0-9]{64})#(\d+)$/i.exec(reference);
    if (!parsed || !Number.isSafeInteger(Number(parsed[2]))) {
      throw new Error("Ingresá la referencia en el formato hash#índice.");
    }
    const [utxo] = (await this.provider.fetchUTxOs(parsed[1].toLowerCase())).filter(
      ({ input }) => input.outputIndex === Number(parsed[2]),
    );
    if (!utxo || utxo.output.address !== this.address || !utxo.output.plutusData) {
      throw new Error("El depósito todavía no está indexado o la referencia no corresponde al contrato.");
    }
    const datum = milestoneDatum(client, first, second);
    if (resolveDataHash(utxo.output.plutusData, "CBOR") !== resolveDataHash(datum)) {
      throw new Error("La billetera o las direcciones no coinciden con las condiciones del depósito.");
    }
    return this.builder.build([
      spend.plutus({ utxo, script: this.script, redeemer: { data: mConStr0([]) } }),
      guard.pubKey({ keyHash: paymentAddress(client).pubKeyHash }),
      output({ address: first, value: { lovelace: firstShare } }),
      output({ address: second, value: { lovelace: secondShare } }),
    ], { payer: wallet });
  }

  async deploy(wallet: TxWallet, address: string) {
    return this.builder.build([
      output({ address, value: {}, scriptRef: this.script, label: "validator" }),
    ], { payer: wallet });
  }
}
