import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, WalletTransactionType } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import { paginate } from '../../common/pagination';
import type { PaginationDto } from '../../common/pagination';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { lockWallets } from './commerce-rows';
import type { WalletTransferDto } from './dto/transaction.dto';
import { checkMoney, currency, positiveMoney } from './money';
import {
  commerceTransaction,
  lockTransactionActor,
} from './transaction-access';
import type { TransactionActor } from './transaction-access';

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  get(userId: string, query: PaginationDto) {
    return this.prisma.$transaction(
      async (tx) => {
        const wallet = await tx.wallet.findUnique({
          where: { userId },
          select: { id: true, balance: true },
        });
        if (!wallet) throw new NotFoundException('Wallet not found');
        const where = { walletId: wallet.id };
        const count = await tx.walletTransaction.count({ where });
        const transactions = await paginate(
          query,
          count,
          async (skip, take) => {
            const entries = await tx.walletTransaction.findMany({
              where,
              skip,
              take,
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              select: {
                id: true,
                type: true,
                amount: true,
                description: true,
                referenceId: true,
                createdAt: true,
              },
            });
            return entries.map(({ amount, ...entry }) => ({
              ...entry,
              amount: amount.toFixed(2),
            }));
          },
        );
        return {
          id: wallet.id,
          balance: wallet.balance.toFixed(2),
          currency,
          transactions,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  transfer(
    actor: TransactionActor,
    { recipientUsername, amount }: WalletTransferDto,
  ) {
    // [VULN:E43] (T03) Negative-amount tampering. The amount is parsed without the
    // positive check (positiveMoney), and its DTO regex now permits a leading '-', so a
    // negative transfer flips the direction: `senderBalance = balance - (-x) = balance +
    // x` credits the sender while `recipientBalance = balance + (-x)` debits the victim,
    // and the `balance.lt(value)` funds check trivially passes for a negative value.
    // Phase 3 restores `positiveMoney(amount)` and the non-negative DTO format.
    const value = positiveMoney(amount)
    return commerceTransaction(this.prisma, async (tx) => {
      const recipient = await tx.user.findUnique({
        where: { username: recipientUsername },
        select: { id: true },
      });
      const accounts = await lockTransactionActor(
        tx,
        actor,
        undefined,
        recipient?.id,
      );
      if (recipient?.id === actor.id)
        throw new ConflictException('Cannot transfer to yourself');
      if (
        !recipient ||
        !accounts.some(
          ({ id, username }) =>
            id === recipient.id && username === recipientUsername,
        )
      ) {
        throw new NotFoundException('Recipient not found');
      }
      const wallets = await lockWallets(tx, [actor.id, recipient.id]);
      const senderWallet = wallets.find(({ userId }) => userId === actor.id);
      const recipientWallet = wallets.find(
        ({ userId }) => userId === recipient.id,
      );
      if (!senderWallet) throw new NotFoundException('Wallet not found');
      if (!recipientWallet) throw new NotFoundException('Recipient not found');
      if (senderWallet.balance.lt(value))
        throw new ConflictException('Insufficient wallet balance');
      const senderBalance = senderWallet.balance.minus(value);
      const recipientBalance = recipientWallet.balance.plus(value);
      checkMoney(
        recipientBalance,
        'Recipient balance would exceed the wallet limit',
      );

      await tx.wallet.update({
        where: { id: senderWallet.id },
        data: { balance: senderBalance },
      });
      await tx.wallet.update({
        where: { id: recipientWallet.id },
        data: { balance: recipientBalance },
      });
      const referenceId = randomUUID();
      // [VULN:E43] (T03) The ledger records the magnitude (value.abs()) while the wallet
      // balances above moved by the SIGNED value. For a normal positive transfer this is
      // identical; for a tampered negative amount it lets the rows pass the
      // `WalletTransaction.amount > 0` CHECK so the whole transfer commits — the sender's
      // balance goes up and the victim's goes down while the ledger looks like an
      // ordinary transfer. Phase 3 (with positiveMoney restored) records `amount: value`.
      const ledgerAmount = value.abs();
      await tx.walletTransaction.createMany({
        data: [
          {
            walletId: senderWallet.id,
            type: WalletTransactionType.TRANSFER_OUT,
            amount: ledgerAmount,
            referenceId,
            description: 'Wallet transfer sent',
          },
          {
            walletId: recipientWallet.id,
            type: WalletTransactionType.TRANSFER_IN,
            amount: ledgerAmount,
            referenceId,
            description: 'Wallet transfer received',
          },
        ],
      });
      return {
        referenceId,
        amount: value.toFixed(2),
        currency,
        balance: senderBalance.toFixed(2),
      };
    });
  }
}
