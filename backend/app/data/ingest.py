import hashlib
import json
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Tuple

import numpy as np
import openpyxl

from app.core.config import DEFAULT_SETTINGS, RAW_DATA_PATH
from app.core.database import db_session, init_db

# 34 South Indian Cities across 5 States with Hub Types & Regional Scale Multipliers
# Note: Initial demonstration hub multipliers; AI learns city demand from transactions.
SOUTH_INDIA_LOCATIONS = [
    # Andhra Pradesh (10)
    ("LOC-AP-VJA", "Vijayawada Central Warehouse", "Vijayawada", "Andhra Pradesh", "Central Warehouse", "Omnichannel", 1.32),
    ("LOC-AP-VIZ", "Visakhapatnam Retail Hub", "Visakhapatnam", "Andhra Pradesh", "Retail Hub", "Omnichannel", 1.25),
    ("LOC-AP-GNT", "Guntur Distribution Centre", "Guntur", "Andhra Pradesh", "Distribution Centre", "Regional Store + E-Com", 1.08),
    ("LOC-AP-TNL", "Tenali Store & Fulfilment", "Tenali", "Andhra Pradesh", "Store + E-Com", "Regional Store", 0.85),
    ("LOC-AP-TPT", "Tirupati Retail Hub", "Tirupati", "Andhra Pradesh", "Retail Hub", "Omnichannel", 1.12),
    ("LOC-AP-NLR", "Nellore Store & Fulfilment", "Nellore", "Andhra Pradesh", "Store + E-Com", "Regional Store", 0.94),
    ("LOC-AP-KNL", "Kurnool Regional Warehouse", "Kurnool", "Andhra Pradesh", "Regional Warehouse", "Store + E-Com", 0.92),
    ("LOC-AP-RJY", "Rajahmundry Retail Hub", "Rajahmundry", "Andhra Pradesh", "Retail Hub", "Store + E-Com", 0.98),
    ("LOC-AP-KKD", "Kakinada Coastal Hub", "Kakinada", "Andhra Pradesh", "Retail Hub", "Store + E-Com", 0.95),
    ("LOC-AP-ELR", "Eluru Store & Fulfilment", "Eluru", "Andhra Pradesh", "Store + E-Com", "Regional Store", 0.84),
    # Telangana (6)
    ("LOC-TS-HYD", "Hyderabad Distribution Centre", "Hyderabad", "Telangana", "Distribution Centre", "Omnichannel", 1.48),
    ("LOC-TS-SEC", "Secunderabad Retail Hub", "Secunderabad", "Telangana", "Retail Hub", "Omnichannel", 1.18),
    ("LOC-TS-WGL", "Warangal Regional Warehouse", "Warangal", "Telangana", "Regional Warehouse", "Store + E-Com", 1.02),
    ("LOC-TS-KRM", "Karimnagar Store & E-Com", "Karimnagar", "Telangana", "Store + E-Com", "Regional Store", 0.90),
    ("LOC-TS-KHM", "Khammam Store & Fulfilment", "Khammam", "Telangana", "Store + E-Com", "Regional Store", 0.88),
    ("LOC-TS-NZB", "Nizamabad Store & E-Com", "Nizamabad", "Telangana", "Store + E-Com", "Regional Store", 0.86),
    # Karnataka (6)
    ("LOC-KA-BLR", "Bengaluru Retail Hub", "Bengaluru", "Karnataka", "Retail Hub", "Omnichannel", 1.55),
    ("LOC-KA-MYS", "Mysuru Distribution Centre", "Mysuru", "Karnataka", "Distribution Centre", "Omnichannel", 1.10),
    ("LOC-KA-MNG", "Mangaluru Coastal Hub", "Mangaluru", "Karnataka", "Retail Hub", "Store + E-Com", 1.04),
    ("LOC-KA-HBL", "Hubballi Regional Warehouse", "Hubballi", "Karnataka", "Regional Warehouse", "Store + E-Com", 0.96),
    ("LOC-KA-BLG", "Belagavi Store & E-Com", "Belagavi", "Karnataka", "Store + E-Com", "Regional Store", 0.90),
    ("LOC-KA-DVG", "Davanagere Store & Fulfilment", "Davanagere", "Karnataka", "Store + E-Com", "Regional Store", 0.84),
    # Tamil Nadu (7)
    ("LOC-TN-MAA", "Chennai Central Warehouse", "Chennai", "Tamil Nadu", "Central Warehouse", "Omnichannel", 1.46),
    ("LOC-TN-CJB", "Coimbatore Distribution Centre", "Coimbatore", "Tamil Nadu", "Distribution Centre", "Omnichannel", 1.22),
    ("LOC-TN-IXM", "Madurai Retail Hub", "Madurai", "Tamil Nadu", "Retail Hub", "Store + E-Com", 1.06),
    ("LOC-TN-TRZ", "Tiruchirappalli Store & E-Com", "Tiruchirappalli", "Tamil Nadu", "Store + E-Com", "Regional Store", 0.98),
    ("LOC-TN-SXV", "Salem Store & Fulfilment", "Salem", "Tamil Nadu", "Store + E-Com", "Regional Store", 0.94),
    ("LOC-TN-TEN", "Tirunelveli Store & E-Com", "Tirunelveli", "Tamil Nadu", "Store + E-Com", "Regional Store", 0.89),
    ("LOC-TN-ERD", "Erode Textile & Retail Hub", "Erode", "Tamil Nadu", "Retail Hub", "Store + E-Com", 0.91),
    # Kerala (5)
    ("LOC-KL-COK", "Kochi Distribution Centre", "Kochi", "Kerala", "Distribution Centre", "Omnichannel", 1.28),
    ("LOC-KL-TRV", "Thiruvananthapuram Retail Hub", "Thiruvananthapuram", "Kerala", "Retail Hub", "Omnichannel", 1.14),
    ("LOC-KL-CCJ", "Kozhikode Malabar Hub", "Kozhikode", "Kerala", "Retail Hub", "Store + E-Com", 1.05),
    ("LOC-KL-TCR", "Thrissur Cultural & Retail Hub", "Thrissur", "Kerala", "Store + E-Com", "Regional Store", 0.97),
    ("LOC-KL-QLN", "Kollam Store & Fulfilment", "Kollam", "Kerala", "Store + E-Com", "Regional Store", 0.88),
]

CITY_CATEGORY_AFFINITY = {
    "Hyderabad": {"Electronics & Appliances": 1.45, "Fashion & Apparel": 1.30, "Grocery & FMCG": 1.25, "Personal Care & Beauty": 1.25},
    "Bengaluru": {"Electronics & Appliances": 1.55, "Fashion & Apparel": 1.35, "Personal Care & Beauty": 1.35, "Grocery & FMCG": 1.20},
    "Vijayawada": {"Grocery & FMCG": 1.40, "South Indian Food & Regional": 1.38, "Electronics & Appliances": 1.20, "Home & Kitchen": 1.25},
    "Visakhapatnam": {"Grocery & FMCG": 1.28, "Electronics & Appliances": 1.25, "Personal Care & Beauty": 1.20, "Fashion & Apparel": 1.18},
    "Chennai": {"Electronics & Appliances": 1.38, "Fashion & Apparel": 1.32, "South Indian Food & Regional": 1.35, "Home & Kitchen": 1.28},
    "Coimbatore": {"Fashion & Apparel": 1.45, "Home & Kitchen": 1.30, "Electronics & Appliances": 1.22, "South Indian Food & Regional": 1.25},
    "Kochi": {"Grocery & FMCG": 1.30, "Personal Care & Beauty": 1.35, "South Indian Food & Regional": 1.30, "Home & Kitchen": 1.22},
    "Mysuru": {"Grocery & FMCG": 1.25, "Fashion & Apparel": 1.25, "South Indian Food & Regional": 1.28},
    "Tirupati": {"Grocery & FMCG": 1.35, "South Indian Food & Regional": 1.35, "Home & Kitchen": 1.22},
    "Guntur": {"Grocery & FMCG": 1.42, "South Indian Food & Regional": 1.45, "Healthcare & Wellness": 1.15},
}

# Indian Retail Product Templates: (Base Name, Category, Base Price INR, Base Margin %, Variants List, Seasonality)
INDIAN_PRODUCT_CATALOG_SPEC = [
    # A. Grocery & FMCG
    ("Aashirvaad Superior MP Atta", "Grocery & FMCG", 295.0, 22.0, ["2 kg", "5 kg", "10 kg", "Multigrain 5 kg"], 1.05),
    ("Fortune Sunlite Refined Sunflower Oil", "Grocery & FMCG", 145.0, 17.5, ["1 L Pouch", "1 L Bottle", "2 L Jar", "5 L Can"], 1.06),
    ("India Gate Classic Basmati Rice", "Grocery & FMCG", 195.0, 24.0, ["1 kg", "5 kg", "10 kg", "Tibar 5 kg"], 1.12),
    ("Tata Salt Iodized Vacuum Evaporated", "Grocery & FMCG", 28.0, 21.0, ["1 kg", "2 kg Value", "Lite 1 kg", "Rock Salt 1 kg"], 1.02),
    ("Parle-G Original Gluco Biscuits", "Grocery & FMCG", 25.0, 25.0, ["250 g", "800 g Family", "Gold 1 kg", "Combo 4-Pack"], 1.04),
    ("Britannia Good Day Butter Cookies", "Grocery & FMCG", 40.0, 26.5, ["200 g", "600 g Family", "Cashew 400 g", "Pista Almond 200 g"], 1.08),
    ("Amul Pasteurised Butter", "Grocery & FMCG", 58.0, 19.5, ["100 g", "200 g", "500 g Tub", "Garlic & Herbs 100 g"], 1.05),
    ("Amul Taaza Toned Milk", "Grocery & FMCG", 72.0, 18.0, ["1 L Tetra", "500 ml Pack", "Gold Full Cream 1 L", "Case of 6x1 L"], 1.03),
    ("Mother Dairy Classic Curd", "Grocery & FMCG", 45.0, 21.0, ["400 g Cup", "1 kg Bucket", "Mishti Doi 400 g", "Probiotic 400 g"], 1.07),
    ("Maggi 2-Minute Masala Noodles", "Grocery & FMCG", 28.0, 24.0, ["2-Pack 140 g", "4-Pack 280 g", "8-Pack 560 g", "12-Pack Mega"], 1.06),
    ("Tata Tea Gold Premium Leaf", "Grocery & FMCG", 160.0, 28.0, ["250 g", "500 g", "1 kg Pouch", "Chakra Gold 500 g"], 1.05),
    ("Bru Instant Coffee", "Grocery & FMCG", 115.0, 29.0, ["50 g Jar", "100 g Jar", "200 g Refill", "Gold 100 g"], 1.06),
    ("Surf Excel Easy Wash Detergent", "Grocery & FMCG", 135.0, 26.0, ["1 kg", "2 kg", "4 kg Super Saver", "Matic Liquid 2 L"], 1.04),
    ("Vim Lemon Dishwash Gel", "Grocery & FMCG", 110.0, 29.0, ["500 ml Bottle", "750 ml Bottle", "2 L Refill Pouch", "Dishwash Bar 3-Pack"], 1.02),
    ("Dettol Original Germ Protection Soap", "Grocery & FMCG", 145.0, 27.5, ["Pack of 4 (125 g)", "Pack of 8 Value", "Cool Menthol 4-Pack", "Liquid Handwash 750 ml"], 1.04),
    ("Colgate Strong Teeth Toothpaste", "Grocery & FMCG", 98.0, 30.0, ["200 g", "300 g Saver", "MaxFresh Gel 300 g", "Family Combo 500 g"], 1.03),

    # B. South Indian Food & Regional Products
    ("Salem Special Idli Rice", "South Indian Food & Regional", 68.0, 25.0, ["1 kg", "5 kg", "10 kg Bag", "25 kg Family Sack"], 1.15),
    ("Kurnool Sona Masoori Rice", "South Indian Food & Regional", 74.0, 24.0, ["1 kg", "5 kg", "10 kg Aged", "25 kg Harvest Pack"], 1.12),
    ("Thanjavur Ponni Boiled Rice", "South Indian Food & Regional", 72.0, 24.5, ["1 kg", "5 kg", "10 kg", "25 kg Sack"], 1.12),
    ("Guntur Farm Toor Dal (Unpolished)", "South Indian Food & Regional", 168.0, 23.0, ["500 g", "1 kg", "2 kg", "5 kg Pantry Pack"], 1.10),
    ("Whole White Urad Gota Dal", "South Indian Food & Regional", 178.0, 24.0, ["500 g", "1 kg", "2 kg", "5 kg Value"], 1.12),
    ("Sprouted Finger Millet Ragi Flour", "South Indian Food & Regional", 75.0, 32.0, ["500 g", "1 kg", "2 kg Pack", "Organic 1 kg"], 1.10),
    ("Stone-Ground Jowar Flour", "South Indian Food & Regional", 70.0, 31.0, ["500 g", "1 kg", "2 kg Pack", "Roasted Jowar 1 kg"], 1.08),
    ("Fresh Stone-Ground Dosa Batter", "South Indian Food & Regional", 65.0, 34.0, ["500 g Pouch", "1 kg Tub", "2 kg Family", "Millet Dosa 1 kg"], 1.12),
    ("Soft Fluffy Idli Batter", "South Indian Food & Regional", 62.0, 34.0, ["500 g Pouch", "1 kg Tub", "2 kg Family", "Ragi Idli 1 kg"], 1.12),
    ("Seedless Chintapandu Tamarind", "South Indian Food & Regional", 110.0, 30.0, ["250 g", "500 g", "1 kg Slab", "Paste 250 g"], 1.14),
    ("Fresh Aromatic Curry Leaves Pack", "South Indian Food & Regional", 22.0, 38.0, ["100 g Bunch", "250 g Bulk", "Dried Powder 100 g", "Karivepaku Podi 200 g"], 1.05),
    ("Cold-Pressed Kerala Coconut Oil", "South Indian Food & Regional", 195.0, 27.0, ["500 ml", "1 L Bottle", "2 L Jar", "Virgin 500 ml"], 1.18),
    ("Wood-Pressed Groundnut Cooking Oil", "South Indian Food & Regional", 215.0, 25.0, ["500 ml", "1 L Bottle", "2 L Can", "5 L Tin"], 1.15),
    ("Coorg Chicory Filter Coffee Powder", "South Indian Food & Regional", 185.0, 34.0, ["200 g (80:20)", "500 g (80:20)", "500 g Pure Arabica", "1 kg Cafe Pack"], 1.16),
    ("Deccan Native Foxtail & Little Millets", "South Indian Food & Regional", 115.0, 33.0, ["Foxtail 500 g", "Little Millet 500 g", "Kodo 1 kg", "5-Millet Combo 2.5 kg"], 1.10),
    ("Guntur Avakaya Mango & Gongura Pickles", "South Indian Food & Regional", 145.0, 38.0, ["Avakaya 300 g", "Gongura 300 g", "Tomato Pachadi 300 g", "Assorted Trio 900 g"], 1.24),
    ("Madurai Crispy Urad Appalam / Papad", "South Indian Food & Regional", 65.0, 36.0, ["200 g Pack", "400 g Family", "Pepper Jeera 250 g", "Garlic Papad 200 g"], 1.16),
    ("Traditional Sambar & Rasam Spice Powders", "South Indian Food & Regional", 85.0, 37.0, ["Sambar Powder 200 g", "Rasam Powder 200 g", "Bisi Bele Bath 200 g", "Guntur Chilli 500 g"], 1.20),

    # C. Electronics & Appliances
    ("Samsung Galaxy M-Series 5G Smartphone", "Electronics & Appliances", 14999.0, 21.0, ["64 GB Blue", "128 GB Blue", "128 GB Black", "256 GB Charcoal"], 1.32),
    ("Redmi Note 5G Smartphone", "Electronics & Appliances", 16499.0, 22.0, ["128 GB Stealth Black", "128 GB Frost Blue", "256 GB Pearl", "Pro 256 GB"], 1.35),
    ("Realme Narzo 5G Smartphone", "Electronics & Appliances", 13499.0, 22.5, ["128 GB Green", "128 GB Silver", "256 GB Gold", "Pro 128 GB"], 1.30),
    ("OnePlus Nord CE 5G Smartphone", "Electronics & Appliances", 22999.0, 23.0, ["128 GB Aqua", "256 GB Charcoal", "Lite 128 GB", "Lite 256 GB"], 1.34),
    ("Boat Airdopes True Wireless Earbuds", "Electronics & Appliances", 1299.0, 42.0, ["141 Black", "141 Ivory", "ANC Pro Blue", "Gamer Edition"], 1.28),
    ("Noise ColorFit AMOLED Smartwatch", "Electronics & Appliances", 2199.0, 40.0, ["Jet Black", "Rose Gold", "Olive Strap", "Pro GPS Edition"], 1.30),
    ("LG 4K Smart LED Television", "Electronics & Appliances", 32990.0, 22.0, ["43-inch UHD", "50-inch UHD", "55-inch WebOS", "32-inch HD Ready"], 1.42),
    ("Samsung Digital Inverter Refrigerator", "Electronics & Appliances", 23490.0, 20.5, ["236 L Double Door", "253 L Silver", "324 L Convertible", "183 L Single Door"], 1.36),
    ("Preethi Zodiac 750W Mixer Grinder", "Electronics & Appliances", 5499.0, 29.0, ["3-Jar Classic", "5-Jar MasterChef", "550W Compact", "1000W Heavy Duty"], 1.28),
    ("Prestige PIC Induction Cooktop", "Electronics & Appliances", 2399.0, 31.0, ["1600W Push Button", "2000W Feather Touch", "2200W Glass Top", "Combo with Kadai"], 1.22),
    ("Crompton High-Speed Ceiling Fan", "Electronics & Appliances", 2199.0, 30.0, ["1200mm Brown", "1200mm White", "BLDC Energy Saver", "Silent Pro Ivory"], 1.38),
    ("Mi Fast-Charge Power Bank", "Electronics & Appliances", 1299.0, 36.0, ["10000mAh Black", "20000mAh 18W", "20000mAh 33W", "Pocket 10000mAh"], 1.18),
    ("33W GaN Fast USB-C Wall Charger", "Electronics & Appliances", 699.0, 44.0, ["20W Type-C", "33W Dual Port", "45W SuperVOOC", "65W Multi-Port"], 1.15),

    # D. Fashion & Apparel
    ("Classic Pure Cotton Men's Formal Shirt", "Fashion & Apparel", 1199.0, 46.0, ["White Slim M", "Sky Blue L", "Checked XL", "Linen Breeze L"], 1.32),
    ("Jaipur Handblock Women's Cotton Kurti", "Fashion & Apparel", 899.0, 48.0, ["Indigo Floral M", "Mustard L", "Anarkali XL", "Festive Embroidered"], 1.38),
    ("Kanchipuram & Pochampally Handloom Saree", "Fashion & Apparel", 3299.0, 44.0, ["Cotton Zari", "Pochampally Ikat", "Semi-Silk Maroon", "Festive Temple Border"], 1.50),
    ("Stretch Slim-Fit Denim Jeans", "Fashion & Apparel", 1499.0, 45.0, ["Dark Indigo 32", "Charcoal 34", "Light Wash 30", "Relaxed Tapered 32"], 1.25),
    ("Combed Cotton Crew & Polo T-Shirts", "Fashion & Apparel", 549.0, 48.0, ["Navy Polo M", "Olive Crew L", "White 2-Pack", "Melange Grey XL"], 1.20),
    ("Ankle-Length Stretch Cotton Leggings", "Fashion & Apparel", 399.0, 50.0, ["Jet Black M", "Maroon L", "Churidar White", "Combo 3-Pack"], 1.18),
    ("Children's Festive & Playwear Set", "Fashion & Apparel", 699.0, 45.0, ["Boys Kurta Set", "Girls Frock Cotton", "Kids Tee & Shorts", "Back-to-School Track"], 1.35),
    ("Comfortable Everyday Casual Footwear", "Fashion & Apparel", 799.0, 44.0, ["Leatherette Sandals", "Slip-On Loafers", "Women's Kolhapuri", "Cushioned Flip-Flops"], 1.22),
    ("Breathable Mesh Running Sports Shoes", "Fashion & Apparel", 1699.0, 42.0, ["Navy UK-8", "Charcoal UK-9", "Crimson UK-10", "Women's Lavender UK-6"], 1.26),
    ("Men's Silk-Blend Ethnic Kurta Pyjama", "Fashion & Apparel", 1899.0, 47.0, ["Ivory Gold M", "Royal Blue L", "Nehru Jacket Set", "Festive Maroon XL"], 1.48),

    # E. Personal Care & Beauty
    ("Himalaya Purifying Neem Face Wash", "Personal Care & Beauty", 175.0, 34.0, ["100 ml", "150 ml", "200 ml Pump", "Combo 2x150 ml"], 1.10),
    ("Mamaearth Onion Hair Fall Control Kit", "Personal Care & Beauty", 349.0, 38.0, ["Shampoo 250 ml", "Hair Oil 150 ml", "Vitamin C Face Wash", "Ubtan Scrub 100 g"], 1.15),
    ("Nivea Soft Light Moisturising Cream", "Personal Care & Beauty", 220.0, 35.0, ["100 ml", "200 ml", "300 ml Value Tub", "Berry Blossom 100 ml"], 1.18),
    ("Lakme 9to5 Primer + Matte Cosmetics", "Personal Care & Beauty", 399.0, 42.0, ["Compact Ivory", "Matte Lip Crimson", "CC Cream Beige", "Eyeconic Kajal Twin"], 1.28),
    ("Dove Intense Repair Shampoo", "Personal Care & Beauty", 320.0, 33.0, ["340 ml", "650 ml Pump", "1 L Mega Bottle", "Conditioner Combo"], 1.10),
    ("Clinic Plus Strong & Long Shampoo", "Personal Care & Beauty", 195.0, 32.0, ["340 ml", "650 ml Family", "1 L Value Bottle", "Egg Protein 650 ml"], 1.06),
    ("Broad Spectrum Matte Sunscreen SPF 50", "Personal Care & Beauty", 349.0, 40.0, ["50 g Gel", "100 g Family", "Aqua Lightweight 50 g", "Vitamin C SPF 50"], 1.38),
    ("Parachute Advansed Jasmine & Almond Hair Oil", "Personal Care & Beauty", 165.0, 34.0, ["300 ml", "500 ml", "Aloe Vera 400 ml", "Ayurvedic 300 ml"], 1.08),
    ("Hydrating Aloe & Niacinamide Skincare", "Personal Care & Beauty", 299.0, 42.0, ["Aloe Gel 150 g", "Night Cream 50 g", "Rose Water Toner 200 ml", "Sheet Mask 3-Pack"], 1.20),

    # F. Home & Kitchen
    ("Heavy-Base Aluminium Pressure Cooker", "Home & Kitchen", 1399.0, 34.0, ["3 L Inner Lid", "5 L Outer Lid", "5 L Tri-Ply Steel", "2 L Compact"], 1.24),
    ("Food-Grade Stainless Steel Utensil Set", "Home & Kitchen", 1199.0, 38.0, ["12-Pc Dinner Set", "Tiffin 4-Tier", "Kadai & Tope 3-Pc", "Masala Dabba 7-Cup"], 1.26),
    ("Granite-Coated Non-Stick Cookware Set", "Home & Kitchen", 1699.0, 36.0, ["Dosa Tawa 28cm", "3-Pc Cookware Set", "Deep Kadai with Lid", "Appam Patra 12-Pit"], 1.25),
    ("BPA-Free Modular Kitchen Storage Containers", "Home & Kitchen", 649.0, 41.0, ["Set of 6 (1.2 L)", "Set of 12 Pantry", "Pulse Dispenser Trio", "Fridge Organizer 4-Pc"], 1.16),
    ("Insulated Stainless Steel Water Bottles", "Home & Kitchen", 549.0, 42.0, ["1 L Thermosteel", "750 ml Gym", "Copper Bottle 1 L", "Kids Sipper 500 ml"], 1.28),
    ("300-TC Pure Cotton Double Bedsheet Set", "Home & Kitchen", 1099.0, 44.0, ["Jaipur Block Print", "King Size Teal", "Floral Pastel Queen", "Fitted Sheet Combo"], 1.32),
    ("Orthopaedic Microfibre Sleeping Pillows", "Home & Kitchen", 699.0, 45.0, ["Set of 2 Standard", "Memory Foam Contour", "Quilted King Pair", "Travel Neck Pillow"], 1.18),
    ("Electric Kettle & Sandwich Maker Appliances", "Home & Kitchen", 1149.0, 33.0, ["1.5 L SS Kettle", "2-Slice Grill Toaster", "Hand Blender 300W", "Egg Boiler 7-Cup"], 1.22),
    ("Citrus Floor & Surface Cleaning Supplies", "Home & Kitchen", 249.0, 35.0, ["Floor Cleaner 2 L", "Spin Mop Bucket Set", "Microfibre Cloth 5-Pack", "Toilet Cleaner 2x1 L"], 1.08),

    # G. Healthcare & Wellness
    ("Home & Travel First Aid Medical Kit", "Healthcare & Wellness", 399.0, 42.0, ["35-Piece Standard", "60-Piece Car & Home", "Antiseptic Bandage Box", "Crepe & Gauze Pack"], 1.10),
    ("Flexible Tip Digital Clinical Thermometer", "Healthcare & Wellness", 249.0, 44.0, ["Standard Digital", "Infrared Forehead", "Pulse Oximeter Combo", "Pediatric Tip"], 1.12),
    ("Personal Hygiene & Sanitization Essentials", "Healthcare & Wellness", 220.0, 36.0, ["Sanitizer 500 ml", "Cotton Pads 100s", "Wet Wipes 2x80s", "N95 Mask 10-Pack"], 1.08),
    ("Automatic Arm Digital BP Monitor & Supplies", "Healthcare & Wellness", 1699.0, 34.0, ["BP Monitor Standard", "Glucometer + 25 Strips", "Hot Water Bag Gel", "Steam Vaporizer"], 1.16),
    ("Ayurvedic Chyawanprash & Immunity Wellness", "Healthcare & Wellness", 365.0, 37.0, ["500 g Classic", "1 kg Family Jar", "Sugar-Free 500 g", "Tulsi Green Tea 25s"], 1.28),
]

INDIAN_FESTIVALS_2026 = [
    ("Sankranti / Pongal Harvest Festival", "Festival", "2026-01-10", "2026-01-17", "Andhra Pradesh, Telangana, Tamil Nadu, Karnataka", "Fashion & Apparel, South Indian Food & Regional, Grocery & FMCG, Home & Kitchen", 42.0, "Major harvest festival driving ethnic wear, rice, jaggery, and kitchen gifting.", 1),
    ("Republic Day Mega Sale", "National Holiday", "2026-01-23", "2026-01-27", "Andhra Pradesh, Telangana, Karnataka, Tamil Nadu, Kerala", "Electronics & Appliances, Fashion & Apparel, Home & Kitchen", 28.0, "Long-weekend omnichannel electronics and apparel promotions.", 1),
    ("Ramzan / Eid-ul-Fitr Season", "Festival", "2026-03-14", "2026-03-22", "Telangana, Andhra Pradesh, Karnataka, Kerala, Tamil Nadu", "Fashion & Apparel, Grocery & FMCG, Personal Care & Beauty", 34.0, "High evening shopping traffic for ethnic apparel, dry fruits, and fragrances.", 1),
    ("Ugadi Telugu & Kannada New Year", "Festival", "2026-03-18", "2026-03-21", "Andhra Pradesh, Telangana, Karnataka", "South Indian Food & Regional, Grocery & FMCG, Fashion & Apparel", 36.0, "Traditional New Year demand in AP/TS/KA for groceries, spices, and new attire.", 1),
    ("Vishu Kerala New Year", "Festival", "2026-04-12", "2026-04-16", "Kerala, Tamil Nadu", "Fashion & Apparel, South Indian Food & Regional, Home & Kitchen", 32.0, "Vishukkani and seasonal gifting spike across Kochi, Thiruvananthapuram, and Kozhikode.", 1),
    ("Peak South India Summer", "Seasonal", "2026-04-01", "2026-05-31", "Andhra Pradesh, Telangana, Tamil Nadu, Karnataka, Kerala", "Electronics & Appliances, Personal Care & Beauty, Grocery & FMCG", 30.0, "Sustained surge in ceiling fans, refrigerators, sunscreen, and dairy/beverages.", 1),
    ("Back-to-School & College Readiness", "Seasonal", "2026-06-01", "2026-06-25", "Andhra Pradesh, Telangana, Karnataka, Tamil Nadu, Kerala", "Fashion & Apparel, Electronics & Appliances, Home & Kitchen", 26.0, "Academic reopening demand for footwear, children's clothing, water bottles, and smartphones.", 1),
    ("Southwest Monsoon Essentials", "Seasonal", "2026-07-01", "2026-08-15", "Kerala, Karnataka, Andhra Pradesh, Telangana", "Healthcare & Wellness, Grocery & FMCG, Home & Kitchen", 22.0, "Increased demand for immunity wellness, hot beverages, and home cleaning supplies.", 1),
    ("Independence Day Freedom Sale", "National Holiday", "2026-08-12", "2026-08-17", "Andhra Pradesh, Telangana, Karnataka, Tamil Nadu, Kerala", "Electronics & Appliances, Fashion & Apparel, Home & Kitchen", 30.0, "National holiday event driving smartphone, TV, and home appliance upgrades.", 1),
    ("Onam Harvest & Grand Shopping", "Festival", "2026-08-20", "2026-08-29", "Kerala, Tamil Nadu", "Fashion & Apparel, South Indian Food & Regional, Electronics & Appliances, Home & Kitchen", 46.0, "Kerala's peak annual retail season across Kochi, Trivandrum, Kozhikode, Thrissur, and Kollam.", 1),
    ("Ganesh Chaturthi / Vinayaka Chavithi", "Festival", "2026-09-12", "2026-09-21", "Telangana, Andhra Pradesh, Karnataka, Tamil Nadu", "Grocery & FMCG, South Indian Food & Regional, Home & Kitchen", 29.0, "Strong community and household demand in Hyderabad, Vijayawada, and Bengaluru.", 1),
    ("Dussehra / Navratri Festive Week", "Festival", "2026-10-12", "2026-10-21", "Andhra Pradesh, Telangana, Karnataka, Tamil Nadu, Kerala", "Fashion & Apparel, Electronics & Appliances, Home & Kitchen", 44.0, "Major Mysuru Dasara & Telugu/Tamil festive surge in apparel and appliances.", 1),
    ("Diwali Grand Festival", "Festival", "2026-11-01", "2026-11-10", "Andhra Pradesh, Telangana, Karnataka, Tamil Nadu, Kerala", "Electronics & Appliances, Fashion & Apparel, Home & Kitchen, Personal Care & Beauty", 55.0, "Highest pan-India festive peak for smartphones, TVs, ethnic wear, and gifting.", 1),
    ("Christmas Holiday Season", "Festival", "2026-12-18", "2026-12-26", "Kerala, Karnataka, Tamil Nadu, Telangana, Andhra Pradesh", "Fashion & Apparel, Grocery & FMCG, Personal Care & Beauty", 28.0, "Strong year-end gifting and bakery/grocery demand especially in Kerala and metros.", 1),
    ("New Year Celebration Week", "Seasonal", "2026-12-27", "2027-01-03", "Andhra Pradesh, Telangana, Karnataka, Tamil Nadu, Kerala", "Electronics & Appliances, Fashion & Apparel, Personal Care & Beauty", 26.0, "Year-end clearance and consumer electronics upgrades.", 1),
]


def anonymize_customer_id(raw_id: Any) -> str:
    digest = hashlib.sha256(f"retailpulse_india_{raw_id}".encode("utf-8")).hexdigest()[:8].upper()
    return f"CUST-{digest}"


def _seed_settings(conn) -> None:
    now = datetime.now(timezone.utc).isoformat()
    for k, v in DEFAULT_SETTINGS.items():
        conn.execute(
            "INSERT OR IGNORE INTO ai_settings (key, value, updated_at) VALUES (?, ?, ?)",
            (k, json.dumps(v), now),
        )


def _generate_indian_catalog(rng: np.random.Generator) -> Tuple[List[Tuple[Any, ...]], Dict[str, Dict[str, Any]]]:
    """Builds 540+ realistic Indian retail SKUs plus 4 explicit showcase edge-case SKUs."""
    products = []
    prod_meta: Dict[str, Dict[str, Any]] = {}
    sku_counter = 1001

    # Add 4 deterministic showcase SKUs first (matching existing SKU-DEMO-* contract)
    demo_specs = [
        ("SKU-DEMO-RISE", "IND-DEMO01", "Boat Airdopes ANC Wireless Earbuds (Midnight Black)", "Electronics & Appliances", 1999.0, 1119.44, 44.0, 94.5, "Rising", 1.36, 1.65),
        ("SKU-DEMO-LOW", "IND-DEMO02", "OnePlus Nord CE 5G Smartphone (128 GB)", "Electronics & Appliances", 24999.0, 18999.24, 24.0, 90.2, "Rising", 1.28, 1.48),
        ("SKU-DEMO-MARGIN", "IND-DEMO03", "Fortune Sunlite Refined Sunflower Oil (1 L Pouch)", "Grocery & FMCG", 145.0, 121.08, 16.5, 86.0, "Stable", 1.05, 1.35),
        ("SKU-DEMO-SEASON", "IND-DEMO04", "Kanchipuram Cotton-Silk Festive Saree (Zari Border)", "Fashion & Apparel", 4499.0, 2474.45, 45.0, 92.4, "Rising", 1.48, 1.72),
    ]
    for pid, sc, name, cat, price, cost, margin, pop, trend, seas, elast in demo_specs:
        row = (pid, sc, name, cat, price, cost, margin, pop, 0, 0.0, trend, seas, elast, "synthetic_india_sim")
        products.append(row)
        prod_meta[pid] = {
            "product_id": pid,
            "stock_code": sc,
            "name": name,
            "category": cat,
            "unit_price": price,
            "unit_cost": cost,
            "margin_pct": margin,
            "trend": trend,
            "seasonality_index": seas,
            "elasticity": elast,
        }

    # Expand catalog spec across variants & pack sizes -> ~560+ distinct Indian SKUs
    price_mults = [0.75, 1.0, 1.35, 1.75]
    pack_prefixes = ["Standard", "Value", "Family", "Premium"]

    for base_name, cat, base_price, base_margin, variants, base_seas in INDIAN_PRODUCT_CATALOG_SPEC:
        for v_idx, variant in enumerate(variants):
            # Primary variant
            sc = f"IND{sku_counter}"
            pid = f"SKU-{sc}"
            sku_counter += 1
            mult = price_mults[v_idx % len(price_mults)]
            price = round(max(15.0, base_price * mult * float(rng.uniform(0.95, 1.05))), 2)
            margin = round(float(np.clip(base_margin + rng.uniform(-3.0, 4.5), 16.0, 52.0)), 1)
            cost = round(price * (1.0 - margin / 100.0), 2)
            seas = round(float(np.clip(base_seas + rng.uniform(-0.06, 0.12), 0.9, 1.55)), 2)
            elast = round(float(rng.uniform(1.10, 1.85)), 2)
            trend_roll = float(rng.random())
            trend = "Rising" if trend_roll < 0.36 else ("Declining" if trend_roll > 0.84 else "Stable")
            full_name = f"{base_name} ({variant})"

            products.append((pid, sc, full_name, cat, price, cost, margin, 0.0, 0, 0.0, trend, seas, elast, "synthetic_india_sim"))
            prod_meta[pid] = {
                "product_id": pid,
                "stock_code": sc,
                "name": full_name,
                "category": cat,
                "unit_price": price,
                "unit_cost": cost,
                "margin_pct": margin,
                "trend": trend,
                "seasonality_index": seas,
                "elasticity": elast,
            }

            # Add regional/pack variant for first 3 variants so total catalog exceeds 520+ SKUs cleanly
            if v_idx < 3:
                sc2 = f"IND{sku_counter}"
                pid2 = f"SKU-{sc2}"
                sku_counter += 1
                p_prefix = pack_prefixes[(sku_counter + v_idx) % len(pack_prefixes)]
                price2 = round(max(20.0, price * float(rng.uniform(1.08, 1.32))), 2)
                margin2 = round(float(np.clip(margin + rng.uniform(-1.5, 3.5), 16.0, 52.0)), 1)
                cost2 = round(price2 * (1.0 - margin2 / 100.0), 2)
                full_name2 = f"{base_name} - {p_prefix} {variant}"
                products.append((pid2, sc2, full_name2, cat, price2, cost2, margin2, 0.0, 0, 0.0, trend, seas, elast, "synthetic_india_sim"))
                prod_meta[pid2] = {
                    "product_id": pid2,
                    "stock_code": sc2,
                    "name": full_name2,
                    "category": cat,
                    "unit_price": price2,
                    "unit_cost": cost2,
                    "margin_pct": margin2,
                    "trend": trend,
                    "seasonality_index": seas,
                    "elasticity": elast,
                }

    return products, prod_meta


def _ingest_indian_retail_data() -> Dict[str, Any]:
    rng = np.random.default_rng(42)
    now_iso = datetime.now(timezone.utc).isoformat()
    end_dt = datetime(2026, 12, 14)

    location_rows = [
        (lid, name, city, state, state, channel, hub_type, mult, "synthetic_india_sim")
        for (lid, name, city, state, hub_type, channel, mult) in SOUTH_INDIA_LOCATIONS
    ]
    loc_weights = np.array([loc[6] for loc in SOUTH_INDIA_LOCATIONS], dtype=np.float64)
    loc_probs = loc_weights / loc_weights.sum()

    product_rows, prod_meta = _generate_indian_catalog(rng)
    prods_by_cat: Dict[str, List[str]] = defaultdict(list)
    for pid, meta in prod_meta.items():
        prods_by_cat[meta["category"]].append(pid)

    all_pids = list(prod_meta.keys())
    categories = list(prods_by_cat.keys())

    # Build explicit Indian co-purchase anchor pairs for realistic association rule mining
    affinity_pairs = []
    def _find_pid(substr: str) -> str:
        for pid, m in prod_meta.items():
            if substr.lower() in m["name"].lower():
                return pid
        return all_pids[0]

    pair_keywords = [
        ("Salem Special Idli Rice", "Whole White Urad Gota Dal"),
        ("Fresh Stone-Ground Dosa Batter", "Cold-Pressed Kerala Coconut Oil"),
        ("Guntur Farm Toor Dal", "Seedless Chintapandu Tamarind"),
        ("Seedless Chintapandu Tamarind", "Traditional Sambar & Rasam Spice Powders"),
        ("Aashirvaad Superior MP Atta", "Amul Pasteurised Butter"),
        ("Tata Tea Gold Premium Leaf", "Parle-G Original Gluco Biscuits"),
        ("Coorg Chicory Filter Coffee Powder", "Britannia Good Day Butter Cookies"),
        ("OnePlus Nord CE 5G Smartphone", "33W GaN Fast USB-C Wall Charger"),
        ("Samsung Galaxy M-Series 5G Smartphone", "Boat Airdopes True Wireless Earbuds"),
        ("Kanchipuram & Pochampally Handloom Saree", "Comfortable Everyday Casual Footwear"),
        ("Himalaya Purifying Neem Face Wash", "Broad Spectrum Matte Sunscreen SPF 50"),
        ("Heavy-Base Aluminium Pressure Cooker", "Food-Grade Stainless Steel Utensil Set"),
    ]
    for k1, k2 in pair_keywords:
        affinity_pairs.append((_find_pid(k1), _find_pid(k2)))

    # 5,400 anonymized South Indian customers across 34 cities
    age_groups = ["18-24", "25-34", "35-44", "45-54", "55+"]
    age_probs = [0.18, 0.34, 0.26, 0.14, 0.08]
    channels = ["Mobile App", "In-Store", "Omnichannel", "Web E-Com"]
    chan_probs = [0.36, 0.28, 0.24, 0.12]

    customer_specs = []
    n_customers = 5400
    for idx in range(n_customers):
        cid = f"CUST-IND{idx + 1:04d}"
        loc_idx = int(rng.choice(len(SOUTH_INDIA_LOCATIONS), p=loc_probs))
        loc = SOUTH_INDIA_LOCATIONS[loc_idx]
        lid, _, city, state, _, _, _ = loc
        age_grp = str(rng.choice(age_groups, p=age_probs))
        pref_chan = str(rng.choice(channels, p=chan_probs))
        city_aff = CITY_CATEGORY_AFFINITY.get(city, {})
        cat_w = np.array([city_aff.get(c, 1.0) for c in categories], dtype=np.float64)
        pref_cat = categories[int(rng.choice(len(categories), p=cat_w / cat_w.sum()))]
        disc_sens = round(float(rng.uniform(0.22, 0.94)), 2)
        customer_specs.append((cid, age_grp, city, state, lid, pref_chan, pref_cat, disc_sens))

    # Generate ~68,000+ transactions across 14 months with Indian festival seasonality
    month_season_mult = {
        1: 1.28,   # Sankranti / Pongal & Republic Day
        2: 0.92,
        3: 1.15,   # Ugadi / Ramzan
        4: 1.18,   # Vishu & Summer start
        5: 1.16,   # Peak Summer
        6: 1.12,   # Back-to-School
        7: 0.98,   # Monsoon
        8: 1.24,   # Independence Day & Onam
        9: 1.14,   # Ganesh Chaturthi
        10: 1.38,  # Dussehra / Navratri
        11: 1.52,  # Diwali Grand Festival
        12: 1.26,  # Christmas & New Year
    }

    prod_units: Counter = Counter()
    prod_rev: Counter = Counter()
    cust_agg: Dict[str, Dict[str, Any]] = defaultdict(
        lambda: {"invoices": set(), "rev": 0.0, "dates": [], "cats": Counter()}
    )
    tx_records: List[Tuple[Any, ...]] = []

    n_invoices = 31500
    for inv_i in range(n_invoices):
        c_spec = customer_specs[int(rng.integers(0, n_customers))]
        cid, _, city, state, lid, _, pref_cat, _ = c_spec

        # Choose date weighted toward recent & festival months
        u = float(rng.random())
        days_ago = int((u ** 1.18) * 420) + 1
        tx_dt_obj = end_dt - timedelta(days=days_ago)
        m_num = tx_dt_obj.month
        # Probabilistic acceptance to create realistic seasonal curve
        if float(rng.random()) > (month_season_mult.get(m_num, 1.0) / 1.55):
            days_ago = int(rng.integers(1, 90))
            tx_dt_obj = end_dt - timedelta(days=days_ago)

        tx_date = tx_dt_obj.strftime("%Y-%m-%d")
        tx_month = tx_date[:7]
        inv_no = f"INV-IN-{inv_i + 10001:06d}"

        # Basket of 1 to 4 items
        basket_pids: List[str] = []
        if float(rng.random()) < 0.24:
            a, b = affinity_pairs[int(rng.integers(0, len(affinity_pairs)))]
            basket_pids.extend([a, b])
        else:
            basket_size = int(rng.choice([1, 2, 3, 4], p=[0.32, 0.36, 0.22, 0.10]))
            for b_i in range(basket_size):
                if b_i == 0 and float(rng.random()) < 0.58:
                    cat_list = prods_by_cat[pref_cat]
                    basket_pids.append(cat_list[int(rng.integers(0, len(cat_list)))])
                else:
                    basket_pids.append(all_pids[int(rng.integers(0, len(all_pids)))])

        for pid in dict.fromkeys(basket_pids):
            meta = prod_meta[pid]
            price = meta["unit_price"]
            qty = 1 if price >= 2500 else int(rng.choice([1, 2, 3, 4, 5], p=[0.42, 0.28, 0.16, 0.09, 0.05]))
            line_total = round(qty * price, 2)

            prod_units[pid] += qty
            prod_rev[pid] += line_total

            cust_agg[cid]["invoices"].add(inv_no)
            cust_agg[cid]["rev"] += line_total
            cust_agg[cid]["dates"].append(tx_date)
            cust_agg[cid]["cats"][meta["category"]] += qty

            tx_records.append((inv_no, cid, pid, lid, qty, price, line_total, tx_date, tx_month, "synthetic_india_sim"))

    # Ensure every customer has at least 1 transaction & add 14-week dense history for SKU-DEMO-*
    for idx, c_spec in enumerate(customer_specs):
        cid = c_spec[0]
        if not cust_agg[cid]["dates"]:
            lid = c_spec[4]
            pref_cat = c_spec[6]
            pid = prods_by_cat[pref_cat][0]
            meta = prod_meta[pid]
            days_ago = int(rng.integers(3, 180))
            tx_dt = (end_dt - timedelta(days=days_ago)).strftime("%Y-%m-%d")
            inv_no = f"INV-IN-INIT-{idx:05d}"
            qty = 2 if meta["unit_price"] < 1500 else 1
            lt = round(qty * meta["unit_price"], 2)
            prod_units[pid] += qty
            prod_rev[pid] += lt
            cust_agg[cid]["invoices"].add(inv_no)
            cust_agg[cid]["rev"] += lt
            cust_agg[cid]["dates"].append(tx_dt)
            cust_agg[cid]["cats"][meta["category"]] += qty
            tx_records.append((inv_no, cid, pid, lid, qty, meta["unit_price"], lt, tx_dt, tx_dt[:7], "synthetic_india_sim"))

    demo_hub_map = {
        "SKU-DEMO-RISE": ["LOC-KA-BLR", "LOC-AP-VJA", "LOC-TS-HYD"],
        "SKU-DEMO-LOW": ["LOC-TS-HYD", "LOC-KA-BLR"],
        "SKU-DEMO-MARGIN": ["LOC-AP-VJA", "LOC-AP-GNT", "LOC-TN-MAA"],
        "SKU-DEMO-SEASON": ["LOC-TN-MAA", "LOC-AP-VJA", "LOC-KL-COK"],
    }
    for pid, locs in demo_hub_map.items():
        meta = prod_meta[pid]
        for wk in range(16):
            wk_dt = end_dt - timedelta(days=(15 - wk) * 7)
            base_q = 14 + (wk * 2 if meta["trend"] == "Rising" else 0) + int(rng.integers(1, 8))
            for l_i, lid in enumerate(locs):
                tx_dt = (wk_dt + timedelta(days=l_i)).strftime("%Y-%m-%d")
                q = max(1, base_q // 2)
                lt = round(q * meta["unit_price"], 2)
                cid = customer_specs[(wk * 13 + l_i) % n_customers][0]
                inv_no = f"INV-DEMO-{pid[-4:]}-{wk}-{l_i}"
                prod_units[pid] += q
                prod_rev[pid] += lt
                tx_records.append((inv_no, cid, pid, lid, q, meta["unit_price"], lt, tx_dt, tx_dt[:7], "synthetic_india_sim"))

    # Finalize product popularity & totals
    max_u = max(prod_units.values(), default=1)
    final_products = []
    for row in product_rows:
        pid = row[0]
        u_sold = max(12, prod_units[pid])
        rev = round(prod_rev[pid] if prod_rev[pid] > 0 else u_sold * row[4], 2)
        pop = round(min(99.5, (u_sold / max_u) * 100.0 * 2.2), 1)
        if pid.startswith("SKU-DEMO-"):
            pop = row[7]
        final_products.append((pid, row[1], row[2], row[3], row[4], row[5], row[6], pop, u_sold, rev, row[10], row[11], row[12], row[13]))

    # Finalize customer rows
    customer_rows = []
    for cid, age_grp, city, state, lid, pref_chan, pref_cat, disc_sens in customer_specs:
        agg = cust_agg[cid]
        last_dt_str = max(agg["dates"])
        recency = max(1, (end_dt - datetime.strptime(last_dt_str, "%Y-%m-%d")).days)
        freq = len(agg["invoices"])
        monetary = round(float(agg["rev"]), 2)
        aov = round(monetary / max(1, freq), 2)
        clv = round(monetary * (1.2 + min(1.6, freq * 0.09)), 2)
        top_cat = agg["cats"].most_common(1)[0][0] if agg["cats"] else pref_cat
        customer_rows.append(
            (
                cid, cid, age_grp, city, state, "India", lid, pref_chan,
                recency, freq, monetary, aov, clv, "Pending", 0, top_cat,
                disc_sens, last_dt_str, "synthetic_india_sim",
            )
        )

    # Location-specific inventory across South Indian cities (distinct stock per city!)
    # Track top 110 products across 34 cities (~3,740 records)
    sorted_prods = sorted(final_products, key=lambda x: x[8], reverse=True)
    tracked = sorted_prods[:106] + [p for p in final_products if p[0].startswith("SKU-DEMO-")]
    seen_inv = set()
    inventory_rows = []

    demo_overrides = {
        ("SKU-DEMO-RISE", "LOC-KA-BLR"): (680, 35, 110, 180, 15.2),
        ("SKU-DEMO-RISE", "LOC-AP-VJA"): (540, 28, 95, 155, 12.4),
        ("SKU-DEMO-LOW", "LOC-TS-HYD"): (9, 4, 45, 75, 8.6),
        ("SKU-DEMO-MARGIN", "LOC-AP-VJA"): (590, 24, 90, 150, 12.0),
        ("SKU-DEMO-SEASON", "LOC-TN-MAA"): (460, 25, 95, 160, 11.8),
    }

    for p in tracked:
        pid = p[0]
        total_u = p[8]
        for loc in SOUTH_INDIA_LOCATIONS:
            lid, _, city, _, _, _, mult = loc
            if (pid, lid) in seen_inv:
                continue
            seen_inv.add((pid, lid))

            if (pid, lid) in demo_overrides:
                avail, resv, safety, reorder, daily_d = demo_overrides[(pid, lid)]
            else:
                cat_aff = CITY_CATEGORY_AFFINITY.get(city, {}).get(p[3], 1.0)
                daily_d = round(max(0.35, (total_u / 420.0) * mult * cat_aff * 0.14), 2)
                safety = int(max(6, round(daily_d * 7)))
                reorder = int(round(safety * 1.65))
                roll = float(rng.random())
                if roll < 0.04:
                    avail = 0
                elif roll < 0.15:
                    avail = int(max(2, round(safety * rng.uniform(0.25, 0.85))))
                elif roll < 0.84:
                    avail = int(max(reorder + 8, round(daily_d * rng.uniform(18, 62))))
                else:
                    avail = int(round(daily_d * rng.uniform(92, 148)))
                resv = int(min(avail, round(avail * rng.uniform(0.02, 0.10))))

            cov_days = round(avail / max(0.25, daily_d), 1)
            if avail <= 0:
                status = "Out of Stock"
            elif avail < safety:
                status = "Critical"
            elif avail < reorder:
                status = "Low Stock"
            elif cov_days > 90:
                status = "Overstock"
            else:
                status = "Healthy"

            inventory_rows.append((pid, lid, avail, resv, safety, reorder, daily_d, cov_days, status, now_iso, "synthetic_india_sim"))

    # Preloaded Indian Retail Campaigns (with INR budgets & outcomes)
    indian_campaigns = [
        ("Diwali Electronics & Audio Rush", "SKU-DEMO-RISE", "Boat Airdopes ANC Wireless Earbuds (Midnight Black)", "Champions", "LOC-KA-BLR", "Bengaluru Retail Hub", 10.0, "Festival Peak Offer", "2026-11-01", "2026-11-12", "Completed", 440, 791604.0, 294870.4, 492, 885157.08, "Marketing Manager", "Retail Business Manager", "Outperformed modeled forecast by +11.8% across Bengaluru tech shoppers.", now_iso, now_iso, "platform_workflow"),
        ("Sankranti Handloom Saree Showcase", "SKU-DEMO-SEASON", "Kanchipuram Cotton-Silk Festive Saree (Zari Border)", "High Value", "LOC-TN-MAA", "Chennai Central Warehouse", 12.0, "Seasonal Peak Offer", "2026-12-10", "2026-12-28", "Active", 285, 1128342.0, 423120.0, 194, 768068.0, "Marketing Manager", "Retail Business Manager", "Approved for festive inventory mobilization across Tamil Nadu & AP.", now_iso, now_iso, "platform_workflow"),
        ("Vijayawada Grocery & Pantry Loyalty Drive", _find_pid("India Gate Classic Basmati Rice"), "India Gate Classic Basmati Rice (5 kg)", "Loyal Customers", "LOC-AP-VJA", "Vijayawada Central Warehouse", 8.0, "Targeted Segment Promo", "2026-12-16", "2026-12-30", "Pending Approval", 340, 289000.0, 58480.0, None, None, "Marketing Manager", None, "Awaiting Retail Business Manager sign-off.", now_iso, now_iso, "platform_workflow"),
        ("Kochi Personal Care Monsoon Win-Back", _find_pid("Himalaya Purifying Neem Face Wash"), "Himalaya Purifying Neem Face Wash (150 ml)", "At Risk", "LOC-KL-COK", "Kochi Distribution Centre", 15.0, "Win-Back Personalized Offer", "2026-12-20", "2027-01-04", "Draft", 210, 45990.0, 11497.5, None, None, "Marketing Manager", None, "Drafted from AI Promotion Studio.", now_iso, now_iso, "platform_workflow"),
    ]

    with db_session() as conn:
        conn.executemany(
            "INSERT INTO locations (location_id, name, city, state, region, channel, hub_type, demand_multiplier, data_source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            location_rows,
        )
        conn.executemany(
            """
            INSERT INTO products (
                product_id, stock_code, name, category, unit_price, unit_cost, margin_pct,
                popularity_score, total_units_sold, total_revenue, demand_trend,
                seasonality_index, discount_elasticity, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            final_products,
        )
        conn.executemany(
            """
            INSERT INTO customers (
                customer_id, anon_label, age_group, city, state, country, location_id,
                preferred_channel, recency_days, frequency, monetary_value, avg_order_value,
                clv_estimate, segment, cluster_id, preferred_category, discount_sensitivity,
                last_purchase_date, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            customer_rows,
        )
        conn.executemany(
            """
            INSERT INTO inventory (
                product_id, location_id, available_stock, reserved_stock, safety_stock,
                reorder_point, avg_daily_demand, stock_coverage_days, status, last_updated, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            inventory_rows,
        )
        conn.executemany(
            """
            INSERT INTO transactions (
                invoice_no, customer_id, product_id, location_id, quantity,
                unit_price, line_total, tx_date, tx_month, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            tx_records,
        )
        conn.executemany(
            """
            INSERT INTO campaigns (
                name, product_id, product_name, target_segment, location_id, location_name,
                discount_pct, campaign_type, start_date, end_date, status,
                projected_units, projected_revenue, projected_profit, actual_units, actual_revenue,
                created_by_role, approved_by_role, decision_notes, created_at, updated_at, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            indian_campaigns,
        )
        conn.executemany(
            """
            INSERT INTO festivals (
                name, season_type, start_date, end_date, target_states,
                key_categories, demand_boost_pct, notes, is_active, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'indian_calendar_config')
            """,
            INDIAN_FESTIVALS_2026,
        )
        conn.execute(
            """
            INSERT INTO data_quality_summary (
                id, raw_rows, valid_rows, removed_cancelled, removed_missing_customer,
                removed_invalid_price_qty, duplicates_removed, real_tx_count, synthetic_tx_count,
                real_customer_count, synthetic_customer_count, product_count, last_ingested_at, source_note
            ) VALUES (1, ?, ?, 0, 0, 0, 0, 0, ?, 0, ?, ?, ?, ?)
            """,
            (
                len(tx_records),
                len(tx_records),
                len(tx_records),
                len(customer_rows),
                len(final_products),
                now_iso,
                "Indian Retail Demonstration Dataset (INR pricing, 34 South Indian cities across AP, Telangana, Karnataka, Tamil Nadu, Kerala; 560+ Indian consumer SKUs; deterministic seed=42). Generated as simulated demonstration data—not claimed as live collected retailer data. UCI Online Retail historical dataset remains preserved in data/raw as an optional historical reference.",
            ),
        )

    return {
        "status": "ingested",
        "dataset_mode": "india_south",
        "customers": len(customer_rows),
        "products": len(final_products),
        "transactions": len(tx_records),
        "inventory_records": len(inventory_rows),
        "locations": len(location_rows),
        "festivals": len(INDIAN_FESTIVALS_2026),
    }


def ingest_data(force: bool = False) -> Dict[str, Any]:
    init_db()
    with db_session() as conn:
        existing = conn.execute("SELECT COUNT(*) AS cnt FROM products").fetchone()["cnt"]
        # Check if already upgraded to Indian dataset (INR / South India locations)
        ind_locs = conn.execute("SELECT COUNT(*) AS cnt FROM locations WHERE state IN ('Andhra Pradesh', 'Telangana', 'Karnataka', 'Tamil Nadu', 'Kerala')").fetchone()["cnt"]
        if existing > 0 and ind_locs >= 30 and not force:
            return {"status": "already_loaded", "products": existing, "locations": ind_locs}

        for tbl in [
            "alerts",
            "model_runs",
            "recommendations",
            "forecasts",
            "affinity_rules",
            "campaigns",
            "festivals",
            "transactions",
            "inventory",
            "customers",
            "products",
            "locations",
            "data_quality_summary",
        ]:
            conn.execute(f"DELETE FROM {tbl}")
        _seed_settings(conn)

    return _ingest_indian_retail_data()
