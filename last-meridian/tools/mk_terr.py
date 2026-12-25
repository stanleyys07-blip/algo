import json,sys
Z=[("arctic","Arctic Command",5),("usa","American Heartland",5),("carib","Caribbean Basin",3),("south","Southern Cone & Amazon",6),("west","Western Europe",6),("east","Eastern Europe",6),("rus","Siberian Front",6),("mid","Middle East",5),("north","North Africa",3),("waf","West Africa",4),("saf","Southern Africa",6),("steppe","Central & South Asia",5),("asia","East Asia",7),("sea","Southeast Asia",4),("oce","Oceania",3)]
R="""
alaska|Alaska|arctic|USA/Alaska
northwest|Northwest Passage|arctic|CAN/Yukon CAN/Northwest_Territories CAN/Nunavut
prairie|Western Canada|arctic|CAN/British_Columbia CAN/Alberta CAN/Saskatchewan CAN/Manitoba
ontario|Ontario|arctic|CAN/Ontario
quebec|Quebec|arctic|CAN/*
greenland|Greenland|arctic|GRL
pacific|Pacific Coast|usa|USA/California USA/Oregon USA/Washington USA/Nevada USA/Hawaii
rockies|Rocky Mountains|usa|USA/Idaho USA/Montana USA/Wyoming USA/Utah USA/Colorado USA/Arizona USA/New_Mexico
midwest|Great Plains|usa|USA/North_Dakota USA/South_Dakota USA/Nebraska USA/Kansas USA/Minnesota USA/Iowa USA/Missouri USA/Wisconsin USA/Illinois USA/Indiana USA/Michigan USA/Ohio
gulf|Gulf States|usa|USA/Texas USA/Oklahoma USA/Arkansas USA/Louisiana USA/Mississippi USA/Alabama USA/Tennessee
atlantic|Atlantic Seaboard|usa|USA/*
mexico|Mexico|carib|MEX
isthmus|Central America|carib|GTM BLZ HND SLV NIC CRI PAN
antilles|Antilles|carib|CUB HTI DOM JAM PRI BHS
colombia|Colombia|south|COL ECU
guiana|Venezuela|south|VEN GUY SUR GUF TTO
andes|Peru & Bolivia|south|PER BOL
amazon|Amazonia|south|BRA/Acre BRA/Rondônia BRA/Roraima BRA/Amazonas BRA/Pará BRA/Amapá BRA/Mato_Grosso
brazil|Eastern Brazil|south|BRA/*
chile|Chile|south|CHL
plata|Argentina|south|ARG URY PRY FLK
iceland|Iceland|west|ISL
isles|British Isles|west|GBR IRL IMN
iberia|Iberia|west|ESP PRT
france|France|west|FRA
germany|Central Europe|west|DEU NLD BEL LUX CHE AUT LIE
italy|Italy|west|ITA SMR VAT MLT
scandi|Scandinavia|east|NOR SWE DNK
baltic|Finland & Baltics|east|FIN EST LVA LTU ALD
poland|Poland & Carpathia|east|POL CZE SVK HUN
balkans|Balkans|east|ROU BGR GRC ALB MKD KOS SRB MNE BIH HRV SVN
ukraine|Ukraine|east|UKR BLR MDA RUS/Crimea RUS/Sevastopol
yamal|Western Siberia|rus|RUS/Yamal-Nenets RUS/Khanty-Mansiy RUS/Tyumen' RUS/Omsk RUS/Tomsk RUS/Novosibirsk RUS/Altay RUS/Gorno-Altay RUS/Kemerovo
yenisei|Yenisei|rus|RUS/Krasnoyarsk RUS/Khakass RUS/Tuva
baikal|Baikal|rus|RUS/Irkutsk RUS/Buryat RUS/Chita
yakutia|Yakutia|rus|RUS/Sakha_(Yakutia)
kamchatka|Kamchatka|rus|RUS/Kamchatka RUS/Chukchi_Autonomous_Okrug RUS/Maga_Buryatdan
amur|Amur|rus|RUS/Amur RUS/Khabarovsk RUS/Primor'ye RUS/Yevrey RUS/Sakhalin
ural|Urals|rus|RUS/Bashkortostan RUS/Chelyabinsk RUS/Kurgan RUS/Sverdlovsk RUS/Perm' RUS/Udmurt RUS/Komi RUS/Nenets RUS/Orenburg RUS/Kirov RUS/Tatarstan RUS/Samara
moscow|Western Russia|east|RUS/*
turkey|Turkey|mid|TUR CYP CYN
levant|Levant & Iraq|mid|SYR LBN ISR PSX JOR IRQ
arabia|Arabia|mid|SAU KWT QAT ARE BHR
aden|Gulf of Aden|mid|YEM OMN
iran|Iran|mid|IRN
caucasus|Caucasus|mid|GEO ARM AZE
morocco|Morocco|north|MAR SAH
algeria|Algeria|north|DZA TUN
libya|Libya|north|LBY
egypt|Egypt|north|EGY
sahel|Western Sahel|waf|MRT MLI SEN GMB GNB BFA
guinea|Guinea Coast|waf|GIN SLE LBR CIV GHA TGO BEN
nigeria|Niger Delta|waf|NGA NER
chad|Chad Basin|waf|TCD CAF CMR
congo|Congo|waf|COD COG GAB GNQ
sudan|Sudan|saf|SDN SDS
horn|Horn of Africa|saf|ETH ERI DJI SOM SOL
rift|Great Rift|saf|KEN UGA TZA RWA BDI
angola|Angola & Zambia|saf|AGO ZMB
zambezi|Zambezi|saf|MOZ ZWE MWI
cape|Southern Cape|saf|ZAF NAM BWA LSO SWZ
madagascar|Madagascar|saf|MDG
kazakh|Kazakhstan|steppe|KAZ
silk|Silk Road|steppe|UZB TKM KGZ TJK
indus|Indus|steppe|AFG PAK
delhi|Northern India|steppe|IND/Ladakh IND/Chandigarh IND/Delhi IND/Himachal_Pradesh IND/Haryana IND/Jammu_and_Kashmir IND/Punjab IND/Rajasthan IND/Uttar_Pradesh IND/Uttarakhand IND/Gujarat IND/Madhya_Pradesh KAS
deccan|Deccan|steppe|IND/Telangana IND/Andhra_Pradesh IND/Kerala IND/Karnataka IND/Goa IND/Maharashtra IND/Tamil_Nadu IND/Puducherry IND/Odisha IND/Chhattisgarh LKA
bengal|Bay of Bengal|steppe|IND/* BGD NPL BTN
xinjiang|Xinjiang|asia|CHN/Xinjiang
tibet|Tibetan Plateau|asia|CHN/Xizang CHN/Qinghai
mongolia|Mongolia|asia|MNG
manchuria|Northeast China|asia|CHN/Heilongjiang CHN/Jilin CHN/Liaoning CHN/Inner_Mongol
yellow|Yellow River|asia|CHN/Gansu CHN/Ningxia CHN/Shaanxi CHN/Shanxi CHN/Hebei CHN/Beijing CHN/Tianjin CHN/Shandong CHN/Henan CHN/Jiangsu CHN/Anhui CHN/Shanghai
pearl|Southern China|asia|CHN/* HKG MAC
korea|Korea|asia|KOR PRK
japan|Japan|asia|JPN
burma|Myanmar|sea|MMR
mekong|Mekong|sea|THA LAO KHM VNM
luzon|Philippines & Taiwan|sea|PHL TWN
sumatra|Malacca Strait|sea|MYS SGP BRN IDN/Aceh IDN/Bengkulu IDN/Lampung IDN/Sumatera_Selatan IDN/Bangka-Belitung IDN/Jambi IDN/Sumatera_Utara IDN/Riau IDN/Kepulauan_Riau IDN/Sumatera_Barat
borneo|Java & Borneo|sea|IDN/Kalimantan_Timur IDN/Jawa_Barat IDN/Jawa_Tengah IDN/Banten IDN/Jakarta_Raya IDN/Kalimantan_Barat IDN/Bali IDN/Jawa_Timur IDN/Kalimantan_Selatan IDN/Kalimantan_Tengah IDN/Yogyakarta IDN/Nusa_Tenggara_Barat
papua|New Guinea|oce|PNG IDN/Papua IDN/Papua_Barat SLB
celebes|Celebes Sea|sea|IDN/* TLS
outback|Western Australia|oce|AUS/Western_Australia AUS/Northern_Territory AUS/South_Australia
coral|Coral Coast|oce|AUS/*
zealand|New Zealand|oce|NZL
"""
T=[]
for l in R.strip().split('\n'):
    a,b,c,d=l.split('|'); T.append(dict(id=a,name=b,zone=c,of=[x.replace('_',' ') for x in d.split()]))
S="alaska-kamchatka greenland-northwest greenland-quebec greenland-iceland iceland-isles iceland-scandi isles-france isles-scandi isles-germany scandi-germany iberia-morocco italy-algeria italy-balkans italy-libya antilles-atlantic antilles-mexico antilles-guiana isthmus-antilles brazil-guinea egypt-turkey aden-horn arabia-horn madagascar-zambezi madagascar-rift madagascar-cape iran-aden japan-korea japan-amur japan-manchuria japan-luzon luzon-pearl luzon-sumatra luzon-celebes sumatra-mekong sumatra-borneo borneo-celebes celebes-papua celebes-outback borneo-outback papua-coral outback-zealand coral-zealand deccan-sumatra caucasus-turkey balkans-turkey scandi-baltic pacific-japan plata-cape indus-aden"
S=[x.split('-') for x in S.split() if x not in('pacific-japan','outback-zealand')]
json.dump(dict(zones=[dict(id=a,name=b,bonus=c) for a,b,c in Z],territories=T,sea=S),open(sys.path[0]+'/territories.json','w'),ensure_ascii=False,indent=0)
