INSERT INTO order_line(id,item,customer,quantity,unit_cents,discount_cents)
SELECT * FROM (VALUES
 (101,'Canvas bag','Amelia Chen',4,1995,400),
 (102,'Travel mug','Dev Patel',3,1200,0),
 (103,'Trail socks','Jesse Kim',6,899,150),
 (104,'Desk lamp','Iris Davis',1,4999,0),
 (105,'Cedar notebook','Nora Ali',2,1750,250)
) WHERE NOT EXISTS (SELECT 1 FROM order_line);
