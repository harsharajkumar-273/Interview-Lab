INSERT INTO workshop VALUES
 ('print','Printmaking',2),('clay','Wheel throwing',1),('glass','Glasswork',3)
 ON CONFLICT DO NOTHING;
INSERT INTO booking VALUES
 (1,'print','Tess Wong',0,'2026-10-01 09:00Z','CONFIRMED'),
 (2,'print','Leo Reyes',0,'2026-10-01 10:00Z','CONFIRMED'),
 (3,'print','Iris Moss',1,'2026-10-01 11:00Z','WAITING'),
 (4,'print','Kai Jain',3,'2026-10-01 12:00Z','WAITING'),
 (5,'print','June Park',3,'2026-10-01 12:01Z','WAITING'),
 (6,'clay','Ash Green',1,'2026-10-02 09:00Z','CONFIRMED'),
 (7,'clay','Jules Hart',0,'2026-10-02 10:00Z','WAITING'),
 (8,'clay','Mia Flores',2,'2026-10-02 11:00Z','WAITING'),
 (9,'glass','Cora West',0,'2026-10-05 08:00Z','CANCELLED'),
 (10,'glass','Jay Lee',1,'2026-10-05 09:00Z','CONFIRMED'),
 (11,'glass','Eli Kim',1,'2026-10-05 10:00Z','CONFIRMED')
 ON CONFLICT DO NOTHING;
