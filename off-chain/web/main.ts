import { BlockfrostProvider, BrowserWallet } from "@meshsdk/core";
import { MilestoneContract } from "../src/milestone";

const settings = document.querySelector<HTMLDetailsElement>("#settings")!;
const form = document.querySelector<HTMLFormElement>("#milestone")!;
const walletSelect = document.querySelector<HTMLSelectElement>("#wallet")!;
const status = document.querySelector<HTMLElement>("#status")!;
const activity = document.querySelector<HTMLUListElement>("#activity")!;
const reference = document.querySelector<HTMLInputElement>("#reference")!;
const actions = Array.from(form.querySelectorAll("button"));

for (const item of BrowserWallet.getInstalledWallets()) {
  walletSelect.add(new Option(item.name, item.id));
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const action = (event.submitter as HTMLButtonElement | null)?.value;
  if (!action) return;
  actions.forEach((button) => { button.disabled = true; });
  status.textContent = "Checking transaction details…";
  try {
    const values = new FormData(form);
    const read = (name: string) => String(values.get(name) ?? "").trim();
    const key = read("key");
    if (!/^[a-zA-Z0-9_-]+$/.test(key)) {
      settings.open = true;
      throw new Error("Enter the API key for your Demeter Preprod Blockfrost port.");
    }
    const endpoint = `https://${key}.cardano-preprod.blockfrost-m1.dmtr.host/api/v0`;
    if (!walletSelect.value) {
      settings.open = true;
      throw new Error("Select the client wallet in Preprod connection settings.");
    }
    if (action === "release" && !read("reference")) {
      reference.focus();
      throw new Error("Enter the confirmed deposit reference in step 2.");
    }
    if (action !== "deploy" && ![read("first"), read("second")].every((address) => address.startsWith("addr_test1"))) {
      throw new Error("Enter both Preprod payment addresses.");
    }
    const wallet = await BrowserWallet.enable(walletSelect.value);
    if (await wallet.getNetworkId() !== 0) throw new Error("Switch your wallet to Cardano Preprod.");
    const client = await wallet.getChangeAddress();
    const contract = new MilestoneContract(new BlockfrostProvider(endpoint), "preprod");
    status.textContent = "Preparing the transaction. Review the details in your wallet.";
    if (action === "fund") {
      const deposit = await contract.fund(wallet, client, read("first"), read("second"));
      await deposit.transaction.sign();
      await deposit.transaction.submit();
      reference.value = deposit.reference;
      reference.focus();
      reference.select();
      showSubmitted(deposit.transaction.txHash, "Deposit submitted", deposit.reference);
    } else {
      const transaction = action === "deploy"
        ? await contract.deploy(wallet, client)
        : await contract.release(wallet, read("reference"), client, read("first"), read("second"));
      await transaction.sign();
      await transaction.submit();
      showSubmitted(transaction.txHash, action === "deploy"
        ? "Validator reference submitted"
        : "Payout submitted");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "The transaction could not be completed.";
    status.textContent = message.includes("account changed")
      ? "Eternl changed accounts. Select the original client account and try again."
      : message;
  } finally {
    actions.forEach((button) => { button.disabled = false; });
  }
});

function showSubmitted(hash: string, title: string, depositReference?: string) {
  status.textContent = depositReference
    ? "Save the deposit reference and check CardanoScan for confirmation before releasing funds."
    : "Check CardanoScan for confirmation.";

  const entry = document.createElement("li");
  const heading = document.createElement("strong");
  heading.textContent = title;
  const transactionId = document.createElement("code");
  transactionId.textContent = depositReference ?? hash;

  const controls = document.createElement("div");
  controls.className = "transaction-actions";
  const explorerLink = document.createElement("a");
  explorerLink.href = "https://preprod.cardanoscan.io/transaction/" + hash;
  explorerLink.target = "_blank";
  explorerLink.rel = "noopener";
  explorerLink.textContent = "View on CardanoScan";

  const copy = document.createElement("button");
  copy.type = "button";
  const copyLabel = depositReference ? "Copy deposit reference" : "Copy transaction ID";
  copy.textContent = copyLabel;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(transactionId.textContent ?? hash);
      status.textContent = depositReference ? "Deposit reference copied." : "Transaction ID copied.";
    } catch {
      status.textContent = "Copy failed. Select the displayed reference to copy it manually.";
    }
  });
  controls.append(copy, explorerLink);
  entry.append(heading, transactionId, controls);
  activity.prepend(entry);
}
