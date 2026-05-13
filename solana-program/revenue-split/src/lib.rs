use solana_program::{
    account_info::{next_account_info, AccountInfo},
    entrypoint,
    entrypoint::ProgramResult,
    instruction::{AccountMeta, Instruction},
    msg,
    program::invoke,
    program_error::ProgramError,
    pubkey,
    pubkey::Pubkey,
};

entrypoint!(process_instruction);

const SPL_TOKEN_ID: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

/// DePIN Gateway Revenue Split Program
///
/// Distributes USDC from a platform authority to N recipients.
/// The 70/30 split is computed off-chain; this program performs
/// the on-chain transfers for transparency.
///
/// Instruction 0: Distribute
///
/// Accounts:
///   0. `[signer]` Platform authority (hot wallet)
///   1. `[writable]` Platform USDC token account (source ATA)
///   2. `[]` SPL Token program
///   3..N `[writable]` Recipient USDC token accounts
///
/// Data:
///   [0]         tag = 0
///   [1..33]     recipient pubkey[0]
///   [33..41]    amount[0] (u64 LE, microUSDC)
///   [41..73]    recipient pubkey[1]
///   [73..81]    amount[1]
///   ...
fn process_instruction(
    _program_id: &Pubkey,
    accounts: &[AccountInfo],
    instruction_data: &[u8],
) -> ProgramResult {
    let (tag, rest) = instruction_data
        .split_first()
        .ok_or(ProgramError::InvalidInstructionData)?;

    match tag {
        0 => distribute(accounts, rest),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}

fn distribute(accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let accounts_iter = &mut accounts.iter();

    let authority = next_account_info(accounts_iter)?;
    let source_token = next_account_info(accounts_iter)?;
    let token_prog = next_account_info(accounts_iter)?;

    if !authority.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if *token_prog.key != SPL_TOKEN_ID {
        return Err(ProgramError::IncorrectProgramId);
    }

    let n = data.len() / 40;
    if data.len() != n * 40 || n == 0 {
        return Err(ProgramError::InvalidInstructionData);
    }

    let mut total: u64 = 0;

    for i in 0..n {
        let off = i * 40;
        let amount = u64::from_le_bytes(
            <[u8; 8]>::try_from(&data[off + 32..off + 40])
                .map_err(|_| ProgramError::InvalidInstructionData)?,
        );

        total = total.checked_add(amount).ok_or(ProgramError::InvalidInstructionData)?;

        let dst = next_account_info(accounts_iter)?;

        let ix = Instruction {
            program_id: SPL_TOKEN_ID,
            accounts: vec![
                AccountMeta::new(*source_token.key, false),
                AccountMeta::new(*dst.key, false),
                AccountMeta::new_readonly(*authority.key, true),
            ],
            data: [&[3u8, 0, 0, 0], &amount.to_le_bytes()].concat(),
        };

        invoke(&ix, &[source_token.clone(), dst.clone(), authority.clone(), token_prog.clone()])?;

        msg!("  #{}: {} USDC", i, amount as f64 / 1_000_000.0);
    }

    msg!("✅ Total: {} USDC to {} recipients", total as f64 / 1_000_000.0, n);
    Ok(())
}
