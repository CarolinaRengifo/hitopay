import { BlockfrostProvider, BrowserWallet } from "@meshsdk/core";
import { MilestoneContract } from "../src/milestone";

const form = document.querySelector<HTMLFormElement>("#milestone")!;
const walletSelect = document.querySelector<HTMLSelectElement>("#wallet")!;
const status = document.querySelector<HTMLElement>("#status")!;
const explorer = document.querySelector<HTMLAnchorElement>("#explorer")!;
const reference = document.querySelector<HTMLInputElement>("#reference")!;
const actions = Array.from(form.querySelectorAll("button"));
let wallet: BrowserWallet | undefined;

for (const item of BrowserWallet.getInstalledWallets()) {
  walletSelect.add(new Option(item.name, item.id));
}
walletSelect.addEventListener("change", () => { wallet = undefined; });

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const action = (event.submitter as HTMLButtonElement | null)?.value;
  if (!action) return;
  actions.forEach((button) => { button.disabled = true; });
  explorer.hidden = true;
  try {
    const values = new FormData(form);
    const read = (name: string) => String(values.get(name) ?? "").trim();
    const key = read("key");
    if (!/^[a-zA-Z0-9_-]+$/.test(key)) throw new Error("Ingresá la API key del puerto Blockfrost de Demeter en Preprod.");
    const endpoint = `https://${key}.cardano-preprod.blockfrost-m1.dmtr.host/api/v0`;
    if (!walletSelect.value) throw new Error("Abrí esta página en un navegador con una billetera compatible instalada.");
    if (action !== "deploy" && ![read("first"), read("second")].every((address) => address.startsWith("addr_test1"))) {
      throw new Error("Ingresá las dos direcciones de pago de Preprod.");
    }
    wallet ??= await BrowserWallet.enable(walletSelect.value);
    if (await wallet.getNetworkId() !== 0) throw new Error("Cambiá la billetera a Preprod.");
    const client = await wallet.getChangeAddress();
    const contract = new MilestoneContract(new BlockfrostProvider(endpoint), "preprod");
    status.textContent = "Preparando la transacción. Revisá los detalles en tu billetera.";
    if (action === "fund") {
      const deposit = await contract.fund(wallet, client, read("first"), read("second"));
      await deposit.transaction.sign();
      await deposit.transaction.submit();
      reference.value = deposit.reference;
      showSubmitted(deposit.transaction.txHash, "Depósito enviado. Guardá la referencia y esperá confirmación antes de liberar.");
    } else {
      const transaction = action === "deploy"
        ? await contract.deploy(wallet, client)
        : await contract.release(wallet, read("reference"), client, read("first"), read("second"));
      await transaction.sign();
      await transaction.submit();
      showSubmitted(transaction.txHash, action === "deploy"
        ? "Referencia del validador enviada. Dirección: " + contract.address
        : "Reparto enviado. Consultá la confirmación y los dos pagos en el explorador.");
    }
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "No se pudo completar la operación.";
  } finally {
    actions.forEach((button) => { button.disabled = false; });
  }
});

function showSubmitted(hash: string, message: string) {
  status.textContent = message;
  explorer.href = "https://preprod.cardanoscan.io/transaction/" + hash;
  explorer.hidden = false;
}
