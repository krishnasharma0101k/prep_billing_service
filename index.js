
import dotenv from "dotenv"
dotenv.config()
import express from "express"
import { connectDB } from "./config/db.js"
import billingRouter from "./routes/billing.route.js"



dotenv.config()



const app = express()
app.use(express.json())



const port = process.env.PORT || 5005

app.get("/", (req, res) => {
    res.send("Hello from Billing-service")
})

app.use("/", billingRouter)


app.listen(port, () => {
    console.log(`Billing Service started on ${port}`);
    
    connectDB()
})
