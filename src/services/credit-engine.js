const db = require('../config/database');

const creditEngine = {
  async getBalance(userId) {
    const result = await db.query(
      'SELECT balance_after FROM credit_ledger WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
      [userId]
    );
    return result.rows.length > 0 ? result.rows[0].balance_after : 0;
  },

  async addEntry(client, userId, type, amount, description, subscriptionId = null, referenceId = null) {
    const balanceResult = await client.query(
      'SELECT balance_after FROM credit_ledger WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE',
      [userId]
    );
    const currentBalance = balanceResult.rows.length > 0 ? balanceResult.rows[0].balance_after : 0;
    const newBalance = currentBalance + amount;

    const result = await client.query(
      `INSERT INTO credit_ledger (user_id, subscription_id, type, amount, balance_after, reference_id, description)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [userId, subscriptionId, type, amount, newBalance, referenceId, description]
    );
    return result.rows[0];
  },

  async allocateCredits(userId, subscriptionId, amount) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const entry = await this.addEntry(
        client, userId, 'allocation', amount,
        `Monthly credit allocation: ${amount} credits`,
        subscriptionId
      );
      await client.query('COMMIT');
      return entry;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async deductCredits(userId, bookingId, amount) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const balance = await this.getBalanceWithLock(client, userId);
      if (balance < amount) {
        throw Object.assign(new Error('Insufficient credits'), { status: 400 });
      }
      const entry = await this.addEntry(
        client, userId, 'deduction', -amount,
        `Booking charge: ${amount} credits`,
        null, bookingId
      );
      await client.query('COMMIT');
      return entry;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async refundCredits(userId, bookingId, amount) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const entry = await this.addEntry(
        client, userId, 'refund', amount,
        `Booking cancellation refund: ${amount} credits`,
        null, bookingId
      );
      await client.query('COMMIT');
      return entry;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async chargeLateCancelFee(userId, bookingId, creditsCost) {
    // R10 per credit = 10 * creditsCost in fee, but deducted as credits
    const feeCreditsCost = Math.ceil(creditsCost * 0.5); // 50% of booking cost as late fee
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      // Refund the original credits
      await this.addEntry(
        client, userId, 'refund', creditsCost,
        `Late cancellation: credits returned`,
        null, bookingId
      );
      // Charge the late cancel fee
      await this.addEntry(
        client, userId, 'late_cancel_fee', -feeCreditsCost,
        `Late cancellation fee: ${feeCreditsCost} credits`,
        null, bookingId
      );
      await client.query('COMMIT');
      return feeCreditsCost;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async chargeNoShowFee(userId, bookingId, creditsCost) {
    // Credits already deducted at booking time, add additional penalty
    const penaltyCost = Math.ceil(creditsCost * 0.25); // 25% additional penalty
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const balance = await this.getBalanceWithLock(client, userId);
      const actualPenalty = Math.min(penaltyCost, balance); // Don't go negative
      if (actualPenalty > 0) {
        await this.addEntry(
          client, userId, 'no_show_fee', -actualPenalty,
          `No-show penalty: ${actualPenalty} credits`,
          null, bookingId
        );
      }
      await client.query('COMMIT');
      return actualPenalty;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async rolloverCredits(userId, subscriptionId, newAllocation, maxRollover) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const currentBalance = await this.getBalanceWithLock(client, userId);

      // Cap rollover at plan limit
      const rolloverAmount = Math.min(currentBalance, maxRollover);
      const expireAmount = currentBalance - rolloverAmount;

      // Expire excess credits
      if (expireAmount > 0) {
        await this.addEntry(
          client, userId, 'expiry', -expireAmount,
          `Credit expiry: ${expireAmount} credits exceeded rollover cap`,
          subscriptionId
        );
      }

      // Add new allocation
      await this.addEntry(
        client, userId, 'allocation', newAllocation,
        `Monthly credit allocation: ${newAllocation} credits`,
        subscriptionId
      );

      await client.query('COMMIT');
      return { rolled: rolloverAmount, expired: expireAmount, allocated: newAllocation };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async expireAllCredits(userId, subscriptionId) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const balance = await this.getBalanceWithLock(client, userId);
      if (balance > 0) {
        await this.addEntry(
          client, userId, 'expiry', -balance,
          'All credits expired: subscription cancelled',
          subscriptionId
        );
      }
      await client.query('COMMIT');
      return balance;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async addPromoCredits(userId, amount, promoCodeId) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const entry = await this.addEntry(
        client, userId, 'promo', amount,
        `Promo code bonus: ${amount} credits`,
        null, promoCodeId
      );
      await client.query('COMMIT');
      return entry;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async addReferralBonus(userId, amount, referralRewardId) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const entry = await this.addEntry(
        client, userId, 'referral_bonus', amount,
        `Referral bonus: ${amount} credits`,
        null, referralRewardId
      );
      await client.query('COMMIT');
      return entry;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async getHistory(userId, limit = 20, offset = 0) {
    const result = await db.query(
      `SELECT id, type, amount, balance_after, description, created_at
       FROM credit_ledger WHERE user_id = $1
       ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );
    return result.rows;
  },

  async getBalanceWithLock(client, userId) {
    const result = await client.query(
      'SELECT balance_after FROM credit_ledger WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE',
      [userId]
    );
    return result.rows.length > 0 ? result.rows[0].balance_after : 0;
  },
};

module.exports = creditEngine;
