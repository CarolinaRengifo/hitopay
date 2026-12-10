# HitoPay milestone escrow

A client funds one contract output with ADA and attaches inline terms specifying their signing key, two collaborator addresses and their shares in lovelace. The interface will track the funded milestone by transaction hash and output index. Submitting proof of delivery is an off-chain step.

To release the escrow, the transaction consumes that output and lists the client as a required signer. Both collaborators must receive at least their agreed amounts at their full addresses. The agreed shares must be positive, their sum must match the ADA-only input, and the recipients must use distinct payment keys separate from the client key. Additional wallet inputs cover the transaction fee. Each release consumes only one HitoPay contract output.

Initial demonstration: 100 ADA, divided into 70 ADA and 30 ADA. There is no cancellation or refund path in this iteration. The milestone validator is being implemented before replacing the generated example flow in the transaction builder and devnet tests.
