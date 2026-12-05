import razorpay from "../config/razorpay.js";
import billing from "../models/billing.model.js";
import crypto from "crypto";

const PLANS = {
  starter: {
    amount: 199,
    interviewCoins: 300,
  },
};

export const createOrder = async (req, res) => {
  try {
    const { planId } = req.body;
    const userId = req.headers["x-user-id"];
    const plan = PLANS[planId];

    if (!plan) {
      return res.status(400).json({
        success: false,
        message: "Invalid plan",
      });
    }

    const order = await razorpay.orders.create({
      amount: plan.amount * 100,
      currency: "INR",
      receipt: `rcpt_${Date.now()}`,
    });

    await billing.create({
      userId,
      amount: plan.amount,
      interviewCoins: plan.interviewCoins,
      razorpayOrderId: order.id,
      status: "created",
    });

    return res.status(201).json({
      success: true,
      order,
      key: process.env.RAZORPAY_KEY_ID,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({
      success: false,
      message: "Failed to create order",
    });
  }
};

export const verifyPayment = async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      req.body;
    const userId = req.headers["x-user-id"];

    const payment = await billing.findOne({
      razorpayOrderId: razorpay_order_id,
      userId,
    });

    if (!payment) {
      return res
        .status(400)
        .json({ success: false, message: "Payment not found" });
    }

    const gensign = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    if (gensign !== razorpay_signature) {
      if (payment.status === "created") {
        payment.status = "failed";
        await payment.save();
      }
      return res
        .status(400)
        .json({ success: false, message: "Payment verification failed" });
    }

    if (payment.status !== "paid") {
      payment.status = "paid";
      payment.razorpayPaymentId = razorpay_payment_id;
      payment.razorpaySignature = razorpay_signature;
      await payment.save();
    }

    // claim the credit atomically so it only happens once
    const claimed = await billing.findOneAndUpdate(
      { _id: payment._id, coinsAdded: false },
      { coinsAdded: true }
    );

    if (!claimed) {
      return res
        .status(200)
        .json({ success: true, message: "Coins already added" });
    }

    try {
      const r = await fetch(
        `${process.env.AUTH_SERVICE_URL}/internal/add-coins`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-internal-key": process.env.INTERNAL_API_KEY,
          },
          body: JSON.stringify({
            userId: payment.userId,
            coins: payment.interviewCoins,
          }),
        }
      );

      const data = await r.json();
      if (!r.ok) throw new Error(data.message || "add coins failed");

      return res.status(200).json({
        success: true,
        message: "Payment successful",
        interviewCoin: data.interviewCoin,
      });
    } catch (err) {
      console.error("credit failed:", err);
      await billing.findByIdAndUpdate(payment._id, { coinsAdded: false });
      return res.status(502).json({
        success: false,
        message: "Paid, but coins not added yet. Contact support.",
      });
    }
  } catch (error) {
    console.error(error);
    return res
      .status(500)
      .json({ success: false, message: "Payment verification failed" });
  }
};