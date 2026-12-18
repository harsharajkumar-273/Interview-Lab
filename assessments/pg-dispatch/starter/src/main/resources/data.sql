INSERT INTO parcel(code,depot,destination) VALUES
 ('LX10','SEA','Fremont'),('LX20','PDX','Pearl District'),('LX30','SEA','Ballard'),
 ('LX40','PDX','Belmont'),('LX50','SEA','Capitol Hill'),('LX60','PDX','Alberta')
 ON CONFLICT DO NOTHING;
INSERT INTO scan(id,code,minute,status) VALUES
 (-12,'LX10',480,'IN_TRANSIT'),(-11,'LX20',495,'IN_TRANSIT'),
 (-10,'LX30',540,'OUT_FOR_DELIVERY'),(-9,'LX30',490,'IN_TRANSIT'),
 (-8,'LX40',550,'DELIVERED'),(-7,'LX40',520,'OUT_FOR_DELIVERY'),
 (-6,'LX50',500,'OUT_FOR_DELIVERY'),(-5,'LX60',505,'DELIVERED')
 ON CONFLICT DO NOTHING;
