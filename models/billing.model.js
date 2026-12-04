import mongoose from "mongoose";


const billingSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    
    amount: {
        type: Number,
        required: true
    },

    interviewCoins: {
        type: Number,
        required: true
    },

    razorpayOrderId: String,
    razorpayPaymentId: String,
    razorpaySignature: String,

    status: {
        type: String,
        enum: ["created", "paid", "failed"],
        default: "created"
    }
},{timestamps: true})

const billing = mongoose.model("billing", billingSchema)


export default billing