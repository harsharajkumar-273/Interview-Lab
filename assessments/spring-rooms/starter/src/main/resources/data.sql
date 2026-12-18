INSERT INTO room SELECT * FROM (VALUES
 ('R11','Orchid',1,6),('R12','Aspen',1,4),('R21','Cedar',2,12),('R24','Juniper',2,8),('R32','Willow',3,5)
) WHERE NOT EXISTS (SELECT 1 FROM room);
INSERT INTO meeting(room_id,start_minute,end_minute)
SELECT * FROM (VALUES ('R11',600,630),('R12',720,780),('R21',900,930))
WHERE NOT EXISTS (SELECT 1 FROM meeting);
