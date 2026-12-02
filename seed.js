require("dotenv").config();
const mongoose = require("mongoose");
const { Product } = require("./models");
const products = [
 ["Fresh Tomatoes","Vegetables","Fresh farm tomatoes","kg",42,55,"https://images.unsplash.com/photo-1546094096-0df4bcaaa337?w=600",80],
 ["Potatoes","Vegetables","Everyday fresh potatoes","kg",30,38,"https://images.unsplash.com/photo-1518977676601-b53f82aba655?w=600",100],
 ["Red Onions","Vegetables","Quality red onions","kg",36,45,"https://images.unsplash.com/photo-1508747703725-719777637510?w=600",90],
 ["Bananas","Fruits","Naturally sweet bananas","dozen",60,75,"https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=600",50],
 ["Apples","Fruits","Crisp seasonal apples","kg",160,190,"https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?w=600",40],
 ["Full Cream Milk","Dairy","Fresh dairy milk","1 litre",64,68,"https://images.unsplash.com/photo-1563636619-e9143da7973b?w=600",60],
 ["Brown Bread","Bakery","Soft whole wheat bread","400 g",45,50,"https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600",35],
 ["Basmati Rice","Staples","Aromatic long grain rice","1 kg",115,140,"https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600",70],
 ["Cooking Oil","Staples","Refined cooking oil","1 litre",145,165,"https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600",45],
 ["Potato Chips","Snacks","Crunchy salted chips","1 pack",20,20,"https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=600",100],
 ["Orange Juice","Beverages","Refreshing fruit juice","1 litre",99,120,"https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=600",30],
 ["Eggs","Dairy","Farm fresh eggs","6 pieces",48,54,"https://images.unsplash.com/photo-1506976785307-8732e854ad03?w=600",40]
].map(([name,category,description,unit,price,mrp,image,stock]) => ({name,category,description,unit,price,mrp,image,stock}));
(async()=>{await mongoose.connect(process.env.MONGO_URI); await Product.deleteMany({}); await Product.insertMany(products); console.log(`Seeded ${products.length} products.`); await mongoose.disconnect();})().catch(e=>{console.error(e);process.exit(1);});
