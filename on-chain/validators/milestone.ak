use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use cardano/address.{Address, VerificationKey}
use cardano/assets
use cardano/transaction.{
  Input, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/authorization
use helpers.{mock_input, mock_output_reference}

pub type Milestone {
  client: VerificationKeyHash,
  first_recipient: Address,
  first_amount: Int,
  second_recipient: Address,
  second_amount: Int,
}

pub type Action {
  Release
}

fn paid_to(outputs: List<Output>, recipient: Address) -> Int {
  list.foldl(
    outputs,
    0,
    fn(output, total) {
      if output.address == recipient {
        total + assets.lovelace_of(output.value)
      } else {
        total
      }
    },
  )
}

validator escrow {
  spend(
    datum: Option<Milestone>,
    _action: Action,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(terms) = datum
    expect Some(own_input) = list.find(
      tx.inputs,
      fn(input) { input.output_reference == own_ref },
    )
    let script_credential = own_input.output.address.payment_credential
    let total = terms.first_amount + terms.second_amount

    expect VerificationKey(first_key) = terms.first_recipient.payment_credential
    expect VerificationKey(second_key) = terms.second_recipient.payment_credential

    and {
      authorization.is_authorized(
        VerificationKey(terms.client),
        tx.extra_signatories,
        tx.withdrawals,
      ),
      first_key != second_key,
      first_key != terms.client,
      second_key != terms.client,
      terms.first_amount > 0,
      terms.second_amount > 0,
      own_input.output.value == assets.from_lovelace(total),
      // Each transaction releases a single milestone.
      list.length(
        list.filter(
          tx.inputs,
          fn(input) {
            input.output.address.payment_credential == script_credential
          },
        ),
      ) == 1,
      paid_to(tx.outputs, terms.first_recipient) >= terms.first_amount,
      paid_to(tx.outputs, terms.second_recipient) >= terms.second_amount,
    }
  }

  else(_) {
    fail
  }
}

const client_key = #"11111111111111111111111111111111111111111111111111111111"

const first_key = #"22222222222222222222222222222222222222222222222222222222"

const second_key = #"33333333333333333333333333333333333333333333333333333333"

fn example_terms() -> Milestone {
  Milestone {
    client: client_key,
    first_recipient: address.from_verification_key(first_key),
    first_amount: 70_000_000,
    second_recipient: address.from_verification_key(second_key),
    second_amount: 30_000_000,
  }
}

fn funded_input(index: Int) -> Input {
  let original = mock_input(mock_output_reference(index))
  let output = Output {
    ..original.output,
    address: address.from_script(
      #"44444444444444444444444444444444444444444444444444444444",
    ),
    value: assets.from_lovelace(100_000_000),
  }
  Input { ..original, output }
}

fn payout(recipient: Address, amount: Int) -> Output {
  let input = mock_input(mock_output_reference(0))
  Output {
    ..input.output,
    address: recipient,
    value: assets.from_lovelace(amount),
  }
}

fn release_tx() -> Transaction {
  let terms = example_terms()
  Transaction {
    ..placeholder,
    inputs: [funded_input(0)],
    extra_signatories: [client_key],
    outputs: [
      payout(terms.first_recipient, terms.first_amount),
      payout(terms.second_recipient, terms.second_amount),
    ],
  }
}

test release_accepts_client_and_both_payouts() {
  escrow.spend(
    Some(example_terms()),
    Release,
    mock_output_reference(0),
    release_tx(),
  )
}

test release_rejects_missing_client_signature() {
  let tx = Transaction { ..release_tx(), extra_signatories: [first_key] }
  !escrow.spend(Some(example_terms()), Release, mock_output_reference(0), tx)
}

test release_rejects_missing_second_payout() {
  let terms = example_terms()
  let tx = Transaction {
    ..release_tx(),
    outputs: [payout(terms.first_recipient, 100_000_000)],
  }
  !escrow.spend(Some(terms), Release, mock_output_reference(0), tx)
}

test release_rejects_two_milestones_in_one_transaction() {
  let tx = Transaction {
    ..release_tx(),
    inputs: [funded_input(0), funded_input(1)],
  }
  !escrow.spend(Some(example_terms()), Release, mock_output_reference(0), tx)
}
