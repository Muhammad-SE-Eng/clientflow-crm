-- Isolated, read-only portfolio dataset. No customer records or usable credentials.
DO $demo$
DECLARE
  org text; actor text; zone text; today date;
  stamp timestamp := now() AT TIME ZONE 'UTC';
  companies text[] := ARRAY['Cedar Atlas','Juniper Loom','Solace Grid','Nova Finch','Harbor Kite','Maple Verse','Lunar Vale','Quartz Meadow','Aspen Ridge','Amber Leaf','Pearl Nest','Willow Cove'];
  people text[] := ARRAY['Amina Shah','Rehan Malik','Zara Noor','Hassan Ali','Sara Khan','Omar Aziz','Noor Iqbal','Ali Raza','Hina Mir','Bilal Saeed','Maya Ahmed','Faiz Zaman'];
  projects text[] := ARRAY['Website redesign','Inventory dashboard','Mobile booking app','Client portal','Support automation','Cloud migration','Sales reporting','Payment integration','Online storefront','Analytics setup','Brand refresh','Product catalogue'];
  amounts int[] := ARRAY[4500,7600,12000,8900,5500,15400,6300,7200,9800,4100,3500,6000];
  company text; contact text; deal text; lead text; task text; stage text;
  result "Outcome"; state text; closed_at timestamp; task_title text; created timestamp;
BEGIN
  org := 'northstar-public-v1';
  actor := 'northstar-viewer';
  zone := 'UTC';
  INSERT INTO "Organization"(id,name,"updatedAt") VALUES(org,'Northstar Studio',stamp);
  INSERT INTO "User"(id,name,email,password,"updatedAt")
    VALUES('northstar-guest','Demo Visitor',gen_random_uuid()::text||'@demo.invalid','!disabled',stamp);
  INSERT INTO "Membership"(id,"orgId","userId",role,"updatedAt")
    VALUES(actor,org,'northstar-guest','Viewer',stamp);
  INSERT INTO "Pipeline"(id,"orgId",name,"updatedAt")
    VALUES('northstar-sales',org,'Sales',stamp);
  INSERT INTO "Stage"(id,"orgId","pipelineId",name,position,outcome,"updatedAt")
    SELECT gen_random_uuid()::text,org,'northstar-sales',label,idx-1,
      (CASE idx WHEN 5 THEN 'Won' WHEN 6 THEN 'Lost' ELSE 'Open' END)::"Outcome",stamp
    FROM unnest(ARRAY['New Opportunity','Qualified','Proposal Sent','Negotiation','Closed Won','Closed Lost'])
      WITH ORDINALITY AS steps(label,idx);
  today := (now() AT TIME ZONE zone)::date;
  FOR i IN 1..12 LOOP
    company:=gen_random_uuid()::text; contact:=gen_random_uuid()::text;
    deal:=gen_random_uuid()::text; lead:=gen_random_uuid()::text; task:=gen_random_uuid()::text;
    created:=stamp-(29-i)*interval '1 day';
    SELECT id,outcome INTO STRICT stage,result FROM "Stage" WHERE "orgId"=org AND position=CASE WHEN i<=6 THEN (i-1)%4 WHEN i<=10 THEN 4 ELSE 5 END;
    closed_at:=CASE WHEN result='Open' THEN NULL ELSE stamp-(13-i)*interval '2 days' END;
    INSERT INTO "Company"(id,"orgId","ownerId",name,industry,size,email,"createdAt","updatedAt")
    VALUES(company,org,actor,companies[i],(ARRAY['Retail','Technology','Design','Logistics'])[(i-1)%4+1],'11–50','team@studio'||i||'.example',created,stamp);
    INSERT INTO "Contact"(id,"orgId","ownerId","companyId","firstName","lastName",email,"jobTitle",status,"createdAt","updatedAt")
    VALUES(contact,org,actor,company,split_part(people[i],' ',1),split_part(people[i],' ',2),lower(split_part(people[i],' ',1))||'@studio'||i||'.example','Operations Manager',CASE WHEN i<=6 THEN 'Prospect' ELSE 'Active' END,created,stamp);
    INSERT INTO "Deal"(id,"orgId","ownerId","companyId","contactId","stageId",name,value,probability,status,expected,closed,"createdAt","updatedAt")
    VALUES(deal,org,actor,company,contact,stage,projects[i],amounts[i],CASE WHEN result='Won' THEN 100 WHEN result='Lost' THEN 0 ELSE (ARRAY[15,40,65,85])[(i-1)%4+1] END,result,coalesce(closed_at::date,today+i*3),closed_at,created+interval '1 day',stamp);
    state:=CASE WHEN i BETWEEN 7 AND 10 THEN 'Converted' WHEN i>10 THEN 'Unqualified' ELSE (ARRAY['Qualified','New','Contacted'])[(i-1)%3+1] END;
    INSERT INTO "Lead"(id,"orgId","ownerId","companyId","firstName","lastName",source,value,status,"contactId","dealId","createdAt","updatedAt")
    VALUES(lead,org,actor,company,split_part(people[i],' ',1),split_part(people[i],' ',2),(ARRAY['Website','Referral','Event','LinkedIn'])[(i-1)%4+1],amounts[i],state,CASE WHEN state='Converted' THEN contact END,CASE WHEN state='Converted' THEN deal END,created,stamp);
    task_title:=(ARRAY['Call ','Send proposal to ','Review timeline with ','Schedule meeting with '])[(i-1)%4+1]||people[i];
    INSERT INTO "Task"(id,"orgId","ownerId","contactId","dealId",name,due,priority,status,"createdAt","updatedAt")
    VALUES(task,org,actor,contact,deal,task_title,today+i-3,CASE WHEN i<=3 THEN 'High' ELSE 'Normal' END,CASE WHEN i>9 THEN 'Completed' WHEN i=3 THEN 'In progress' ELSE 'Pending' END,created+interval '2 days',stamp);
    INSERT INTO "Note"(id,"orgId","ownerId","dealId",body,"updatedAt") VALUES(gen_random_uuid()::text,org,actor,deal,'Discovery call with '||people[i]||' covered scope and budget for '||projects[i]||'.',stamp);
    INSERT INTO "Activity"(id,"orgId","ownerId",kind,target,event,"createdAt","updatedAt") VALUES
    (gen_random_uuid()::text,org,actor,'contacts',contact,'Imported contact · '||people[i],stamp-i*interval '3 seconds',stamp),
    (gen_random_uuid()::text,org,actor,'deals',deal,'Imported deal · '||projects[i],stamp-i*interval '3 seconds'+interval '1 second',stamp),
    (gen_random_uuid()::text,org,actor,'tasks',task,'Imported task · '||task_title,stamp-i*interval '3 seconds'+interval '2 seconds',stamp);
  END LOOP;
END $demo$;
