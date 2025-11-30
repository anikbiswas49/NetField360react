import { createClient } from "@supabase/supabase-js";

// 🔥 DIRECT KEYS (your actual Supabase project)
const supabaseUrl = "https://ocxhfisdnumrybqizcyc.supabase.co";
const supabaseAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9jeGhmaXNkbnVtcnlicWl6Y3ljIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM1MTAzNjAsImV4cCI6MjA3OTA4NjM2MH0.Ly6KYYPaNV3ME5GiINdkCQo7P8tIxybbVTViNObWjvk";

// Create client
const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Export correctly
export default supabase;
