INSERT INTO bin(code,sku,label,on_hand,reorder_point)
SELECT * FROM (VALUES
 ('A14','KB-101','Wireless keyboard',12,4),
 ('B22','HS-300','Studio headset',3,3),
 ('C01','WD-410','Oak monitor stand',6,2),
 ('D11','UC-020','USB-C cable',0,5),
 ('E08','MC-001','Travel mouse',18,6)
) WHERE NOT EXISTS (SELECT 1 FROM bin);
