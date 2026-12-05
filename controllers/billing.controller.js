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
      return res.status(400).json({
        success: false,
        message: "Payment not found",
      });
    }

    if (payment.status === "paid") {
      return res.status(200).json({
        success: true,
        message: "Payment already verified",
      });
    }

    const gensign = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    if (gensign !== razorpay_signature) {
      payment.status = "failed";
      await payment.save();

      return res.status(400).json({
        success: false,
        message: "Payment verification failed",
      });
    }

    payment.status = "paid";
    payment.razorpayPaymentId = razorpay_payment_id;
    payment.razorpaySignature = razorpay_signature;
    await payment.save();

    // TODO: add payment.interviewCoins to the user (internal auth endpoint)

    return res.status(200).json({
      success: true,
      message: "Payment successful",
      coins: payment.interviewCoins,
    });
  } catch (error) {
    console.error(error);

    if (req.body?.razorpay_order_id) {
      try {
        await billing.findOneAndUpdate(
          { razorpayOrderId: req.body.razorpay_order_id, status: "created" },
          { status: "failed" }
        );
      } catch (e) {
        console.error(e);
      }
    }

    return res.status(500).json({
      success: false,
      message: "Payment verification failed",
    });
  }
};