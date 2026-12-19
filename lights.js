// Traffic lights that can be read from NYC DOT camera pictures (see "Lights" in README.md).
// Each entry: the camera id, the traffic its signal controls, and a box around the signal head in
// 352x240 picture pixels (pictures of another size are scaled to it). Boxes were marked by hand at
// night from a few minutes of pictures and checked frame by frame; the direction comes from the
// camera's "Facing ..." caption: a signal face pointed at the camera controls traffic heading the way
// the camera looks. Operators can re-aim these cameras, so a box can drift off its light over time.
// The entries after York Ave @ 72 St came from a scan of every camera on 2026-12-19 (40 night pictures
// each, then 60 more): boxes the app reads red and green in steady turns in both captures, each checked by
// eye. Their dir comes from the camera's heading plus the NYC Street Centerline (CSCL) one-way data for
// the streets in the camera's name; '' where the two don't agree or the heading is unknown.
// relay: the address of the picture relay (relay/worker.js). Empty turns the feature off.
window.NYC_LIGHTS = {
  checked: '2026-12-19',
  relay: 'https://nyc-lights-relay.nyc-cams-pukt.workers.dev',
  lights: [
    {id: 'f2b94b32-fc41-42b6-935d-8330374ca05a', dir: '1 Ave northbound', box: [148, 88, 7, 10]}, // 1 Ave @ 110 St
    {id: '311a7ce2-4648-45f7-8b69-32709361adb7', dir: '1 Ave northbound', box: [100, 96, 13, 27]}, // 1 Ave @ 96 St
    {id: 'b5cf34ce-697e-42a1-b22f-8eb2c1f3e79e', dir: '1 Ave northbound', box: [79, 66, 7, 13]}, // 1 Ave @ E. Houston St
    {id: '6024ac17-0c26-4435-96e5-560c41b920ad', dir: '11 Ave northbound', box: [212, 47, 8, 9]}, // 11 Ave @ 57 St
    {id: '66810a94-7065-4f6e-b306-3d3088930d89', dir: 'Rt 9A northbound', box: [237, 75, 8, 24]}, // 11 Ave/Rt 9A @ 14 St
    {id: '9bd74b87-32d1-4767-8081-86a2e83f28f2', dir: '42 St eastbound', box: [190, 102, 8, 14]}, // 12 Ave @ 42 St
    {id: '786650de-d254-47dc-aa8a-de9a4c231a2a', dir: '23 St westbound', box: [338, 78, 7, 14]}, // 2 Ave @ 23 St
    {id: '214340ac-8243-4820-b924-f36caff361e2', dir: '2 Ave southbound', box: [262, 71, 7, 10]}, // 2 Ave @ 36 St-Midtown Tunnel
    {id: '02d7db8e-481d-477e-9cdb-a2b6c6ec1ca3', dir: '14 St eastbound', box: [31, 51, 8, 13]}, // 2 Ave @ E 14 St
    {id: '63bf5db0-582d-4482-ad51-52338c7f9906', dir: '14 St eastbound', box: [272, 62, 10, 28]}, // 3 Ave @ 14 St
    {id: '10c5f42d-6b32-4533-9c35-5715af4e4c76', dir: '86 St eastbound', box: [96, 69, 9, 16]}, // 3 Ave @ E 86 St
    {id: 'f4e822f7-d2a2-4146-851c-04b2fa6d5265', dir: '5 Ave southbound', box: [72, 66, 9, 15]}, // 5 Ave @ 42 St
    {id: 'cd949f21-54b2-4d11-8aae-4ffba8654271', dir: '5 Ave southbound', box: [79, 120, 9, 26]}, // 5 Ave @ E 60 St
    {id: '4f3f56e3-f68e-4b60-a4ba-153ecb9094f7', dir: '6 Ave northbound', box: [234, 55, 7, 22]}, // 6 AVE @ 50 St
    {id: 'fcfbaa3d-13e5-4687-9688-ae1eab37c723', dir: '23 St westbound', box: [45, 51, 7, 25]}, // 7 Ave @ 23St
    {id: '4850e464-1111-4b5d-a72d-f54a0e12a789', dir: '8 Ave northbound', box: [177, 87, 10, 10]}, // 8 Ave @ 49 St
    {id: '0bbea8bd-10f1-4126-b3c5-9e9432eab749', dir: 'Atlantic Ave eastbound', box: [38, 88, 12, 17]}, // Atlantic Ave @ Pennsylvania Ave
    {id: '7f865d20-e4f4-4f7c-88db-c0edf88a9501', dir: '145 St eastbound', box: [76, 105, 9, 21]}, // Broadway @ 145 St
    {id: '65440c6b-ee6c-4406-8542-2992b6edf3f5', dir: 'Lexington Ave southbound', box: [314, 59, 9, 18]}, // Lexington Ave @ 72 St
    {id: '836186cd-6fba-49d3-86ec-df4973fbae5e', dir: 'Lexington Ave southbound', box: [317, 75, 7, 27]}, // Lexington Ave @ 76 St
    {id: '2f504422-66f8-4ddc-805f-8744279a1a6e', dir: 'Northern Blvd westbound', box: [115, 133, 8, 10]}, // Northern Blvd @ 68 St
    {id: '26b347aa-b8c0-4539-b061-87c8a6472d04', dir: 'Ocean Pkwy northbound', box: [168, 121, 8, 17]}, // Ocean Pkwy @ Kings Hwy
    {id: 'f4d2c0f5-0148-45e7-95ba-a5185d8e8060', dir: 'Park Ave northbound', box: [156, 34, 10, 9]}, // Park Ave @ 57 St
    {id: '19c66e73-e218-42d8-af0b-a0ca53e6bf86', dir: 'Queens Blvd westbound', box: [261, 135, 8, 14]}, // Queens Blvd @ 51 St
    {id: 'd45fb588-de4c-4139-9e27-5b2d4c371b3d', dir: 'York Ave southbound', box: [37, 62, 8, 18]}, // York Ave @ 72 St
    {id: '23994d9e-7e59-4808-8d47-405f779d19cf', dir: '14 St eastbound', box: [85, 42, 11, 22]}, // 1 Ave @ 14 St
    {id: 'eafc65f5-6ff9-4203-905f-3995b9fbc9eb', dir: '', box: [6, 194, 13, 26]}, // 1 Ave @ 23 St
    {id: 'f0e5c9aa-7700-4918-834f-c106189bde4b', dir: '42 St eastbound', box: [205, 64, 13, 26]}, // 1 Ave @ 42 St
    {id: '79f45918-c13e-4357-9ccb-9e3e7ea5b6af', dir: '1 Ave northbound', box: [175, 33, 7, 12]}, // 1 Ave @ 57 st
    {id: 'f7c4d5d5-f4d4-4590-9459-6491507ae9f9', dir: '1 Ave northbound', box: [32, 32, 7, 12]}, // 1 Ave @ 59 St
    {id: '91567cf3-e527-4bb7-a6a6-e95656af5ca8', dir: '1 Ave northbound', box: [159, 114, 7, 12]}, // 1 Ave @ E 120 Street
    {id: '3809d95f-f99e-4eca-9121-9c7db73f8cbd', dir: '', box: [288, 64, 7, 12]}, // 12 Ave @ 34 St
    {id: 'ac9ea7e9-4ab8-4188-be33-40266bcf9378', dir: '', box: [58, 111, 9, 14]}, // 2 AVE @ 86 St
    {id: '1fe143ba-7133-422f-b594-d6712559c523', dir: '', box: [184, 48, 7, 12]}, // 2 Ave @ 125 St
    {id: '05468f62-4092-4ff5-9bb6-0f70e56ff544', dir: '', box: [298, 90, 7, 12]}, // 2 Ave @ 49 St
    {id: '5674d0ea-703a-43c3-bea7-2b372d1eb00b', dir: '2 Ave southbound', box: [212, 38, 7, 12]}, // 2 Ave @ 72 St
    {id: '074b4e06-5090-47a5-b672-8b15780c9255', dir: '2 Ave southbound', box: [153, 59, 7, 12]}, // 2 Ave @ 79 St
    {id: '927f8797-4a7e-4b6d-b11f-cee68a027dc9', dir: '2 Ave southbound', box: [280, 43, 7, 12]}, // 2 Ave @ E 102 St
    {id: '08ad39a9-300a-47f7-a708-2670843e6add', dir: '', box: [30, 95, 13, 26]}, // 2 Ave @ E 116 St
    {id: '9cc8495e-aeee-4759-adba-5a6bf5efd4b9', dir: '23 St westbound', box: [289, 26, 7, 12]}, // 3 Ave @ 23 St
    {id: '88278063-8891-4144-9295-f5dc9a94d2ea', dir: '3 Ave southbound', box: [328, 27, 9, 18]}, // 3 Ave @ 60 St
    {id: '7faf5dd7-7f16-48c2-a35e-fee36f3da7d4', dir: '3 Ave southbound', box: [334, 102, 7, 12]}, // 3 Ave @ 63rd St
    {id: 'ebac5b6e-bd3a-4046-926b-7446edab9bee', dir: '3 Ave southbound', box: [220, 90, 7, 12]}, // 3 Ave @ E 14 St
    {id: 'db8c2d21-00cd-4508-945d-38fcd92367d2', dir: '3 Ave northbound', box: [144, 43, 7, 12]}, // 3 Ave @ Prospect Ave
    {id: 'ed0f8bd4-fe44-4f86-98a9-91f45b446200', dir: '3 Ave northbound', box: [0, 75, 7, 12]}, // 3 Ave @ Union St
    {id: '11ce0ee6-349b-4120-a66e-6299d28915f5', dir: '3 Ave southbound', box: [275, 125, 9, 18]}, // 3rd Av. @ E 156 St.
    {id: '3486cafa-aab2-418a-baa4-89dcc438e8c9', dir: '', box: [44, 35, 7, 12]}, // 5 Ave @ 23 St
    {id: '8933100a-8229-42fe-b4b2-265db410d7ae', dir: '5 Ave southbound', box: [171, 54, 11, 22]}, // 5 Ave @ 46 St
    {id: 'f2a7f677-64db-4dd9-9810-82e4910c7799', dir: '5 Ave southbound', box: [141, 93, 7, 12]}, // 5 Ave @ 84 St
    {id: '1dddf912-4718-4b2a-94dd-1f793a9ed22c', dir: '', box: [310, 85, 7, 12]}, // 6 Ave @ 49 St
    {id: '11ab327a-184e-4630-b510-485d18e4a896', dir: '', box: [183, 183, 7, 12]}, // 6 Ave @ 65 St - Ent EB BQE/Gowanus
    {id: 'b0cbb042-de0a-449f-b5d1-49f68a9bf2ae', dir: '', box: [222, 53, 9, 18]}, // 7 Ave @ 36 St
    {id: '5d055599-875a-4010-991f-e7e454889052', dir: '', box: [321, 55, 7, 12]}, // 7 Ave @ 40 St
    {id: '089d8066-4e5e-4549-9496-a5f4ffb56ef5', dir: '7 Ave southbound', box: [115, 68, 11, 22]}, // 7 Ave @ 9 St
    {id: '6a85384f-d82e-4bff-b5f1-15c22cca70e6', dir: '', box: [170, 60, 11, 22]}, // 8th Ave @ 33rd St
    {id: 'defa5e30-d6c7-4582-9ceb-03ff0fe7b93a', dir: '', box: [228, 96, 7, 12]}, // 9 Ave @ 34 St
    {id: '98c2de4e-fa0c-41d0-b1ea-6d1df833d792', dir: '', box: [153, 63, 13, 26]}, // Allan St (1 Ave) @ Houston St (B)
    {id: 'fb31c502-9b4a-4c19-9b26-5b84a1a39ec3', dir: 'Amsterdam Ave northbound', box: [158, 155, 7, 12]}, // Amsterdam Ave @ 79 St
    {id: '053afe02-e1b3-4bea-9995-787e72c7fff4', dir: '', box: [205, 38, 9, 14]}, // Atlantic Ave @ Barclays Center
    {id: 'e016c2e4-a602-4c4d-ab9e-fadfa7f4e703', dir: '', box: [314, 40, 9, 18]}, // Atlantic Ave @ Highland Pl (Berriman St)
    {id: 'b5d8fe4f-1cf5-4cd8-8211-8353e68da1cb', dir: '', box: [166, 30, 7, 12]}, // Atlantic Ave @ Vanderbilt Ave
    {id: '1ccb8d7c-43d4-450e-b40c-79527766db75', dir: '', box: [235, 98, 7, 12]}, // Audobon Ave @ W 181 ST
    {id: '45756112-04f9-429f-9754-1939e25f4184', dir: '', box: [243, 184, 7, 12]}, // BB-68 South Rdwy @ Above Water St/Bklyn
    {id: '28880add-7b37-4d5f-8414-ad32aaab6c13', dir: '', box: [265, 83, 7, 12]}, // Beach Channel Dr @B 101 St
    {id: 'cbd86999-5bb1-4f2d-addd-dbf15fa3609d', dir: '', box: [231, 35, 11, 22]}, // Boston Rd @ Gun hill Rd
    {id: 'd4338b6b-ddf6-41e9-9a64-1f0dd0b8ebdf', dir: '', box: [132, 58, 7, 12]}, // Boston Rd. @ E 169 St
    {id: 'afff9762-e6d4-4b4d-a2e7-60c13763dd16', dir: 'Cooper Sq northbound', box: [298, 158, 9, 14]}, // Bowery @ Cooper Sq & 4 St
    {id: 'd8122408-7092-41ba-a9db-ef8847edeaef', dir: '43 St westbound', box: [331, 93, 13, 26]}, // Broadway @ 43 St
    {id: '769a2e94-5bbc-4a03-86a7-39d3a70213f7', dir: '', box: [70, 76, 7, 12]}, // Broadway @ 96 St
    {id: 'd24b0435-67e7-498a-91f6-f3a65bd86be2', dir: '', box: [329, 96, 7, 12]}, // Bruckner Expy @ Wilkinson Ave
    {id: 'c8b15922-4262-459a-85d5-17442ec9c54f', dir: '', box: [141, 119, 7, 12]}, // C1-MDE-09-SB_at_Depot_Pl-Ex7-CBX
    {id: '1a626331-3c36-48bd-91a5-edd930c314c0', dir: '', box: [300, 88, 7, 12]}, // C1-MDE-12-SB_at_Heath_Ave-Ex9
    {id: 'ea774ec2-327b-4f3d-97ac-fd404c612cb1', dir: '', box: [248, 65, 7, 12]}, // C2-BQE-02_WB_at_Union_St-Ex26
    {id: 'b18d0e36-c053-435d-921e-813ab5f65a0a', dir: '', box: [330, 94, 9, 14]}, // C2-BQE-22-WB_at_Lee_Ave-Ex31
    {id: '1572a83a-0a4f-4a7b-84a0-fec0890a2de3', dir: '', box: [142, 73, 7, 12]}, // C4-WST-03-Med_at_Vestry_St
    {id: 'ed12f2da-9f65-44f0-a162-123c412716c6', dir: '', box: [261, 113, 7, 12]}, // Canal Street @ Allen Street
    {id: '7c9ef8dd-7587-4e39-b486-13ef4c7e5721', dir: 'Central Park W northbound', box: [178, 28, 7, 12]}, // Central Park West @ 100 St
    {id: '984ebbad-ca64-41d8-8008-63aaae316952', dir: '', box: [56, 28, 7, 12]}, // Central Park West @ 72 St
    {id: '8a6bc417-4877-4ebe-8052-88c1b261baf1', dir: '86 St westbound', box: [10, 98, 7, 12]}, // Central Park West @ 86 St
    {id: '19a2c89d-ea4d-437a-ae0c-2902ade217d6', dir: 'Central Park W northbound', box: [140, 98, 7, 12]}, // Central Park West @ 96 St
    {id: 'd3ab8634-97be-4229-9aa3-c3637ff66ea9', dir: '', box: [324, 92, 7, 12]}, // Columbia St @ Degraw St
    {id: '557af346-2f9f-4306-8388-3974b7a49e4d', dir: '', box: [257, 37, 7, 12]}, // Crescent st @ 41 Ave
    {id: '6041c9a9-4414-4442-9acd-a723eccd9277', dir: '', box: [113, 50, 7, 12]}, // Cross Bay Blvd @ 157 Ave
    {id: '5aa32e02-77f7-436b-9887-fbb7a84a3489', dir: '', box: [9, 41, 7, 12]}, // Cross Island Expy @ 14 Ave
    {id: 'a3058350-1552-459f-8379-2fd06895e70a', dir: '', box: [164, 49, 7, 12]}, // Delancey St @ Bowery St
    {id: '1f0cfaad-4c0a-46e8-a5e3-f206d83a875d', dir: '', box: [155, 14, 7, 12]}, // Delancy St @ Essex St
    {id: '53295394-387c-4a43-b472-52494ac8122e', dir: '', box: [182, 97, 7, 12]}, // Drumgoole Rd E @ Bloomingdale Rd - quad - ptz - 143.26
    {id: '8c4595b4-b1cd-4707-8fe8-3178c4ca93d1', dir: '', box: [292, 41, 7, 12]}, // Drumgoole Rd West @ Arthur Kill Rd - ptz -141.58
    {id: '3546896d-d4c6-4966-8a43-2fe62e26526f', dir: '', box: [184, 111, 7, 12]}, // E 8 St @ Lafayette St
    {id: '9dbb3101-9918-4b61-946f-a34d7c7c662b', dir: '', box: [196, 84, 7, 12]}, // East Houston St @ Ave B
    {id: '66533d67-7fe3-4250-b850-88c2fd7ec0e0', dir: '', box: [87, 68, 7, 12]}, // Father Capodanno Blvd @ Midland Ave
    {id: 'fbaafcae-6f48-46ab-b6c7-b8919bcd5986', dir: '', box: [286, 60, 7, 12]}, // Flatbush Ave @ Kings Hwy
    {id: '6b81f2fd-acf3-4af2-adc1-42250156ece8', dir: '', box: [268, 70, 7, 12]}, // Flatbush Ave @ Tillary St
    {id: '90f5542f-c3cf-4df2-a9b0-27a85606d659', dir: '', box: [224, 102, 7, 12]}, // Flatbush Ave@ 6 Ave
    {id: '8c13c3b4-b227-4278-9beb-e58314c042d5', dir: '', box: [334, 46, 7, 12]}, // Flushing Ave @ 61 St
    {id: 'b9085289-750b-403a-8031-681678d35ae0', dir: '', box: [152, 32, 7, 12]}, // Flushing Ave @ Fresh Pond Rd
    {id: '7b0f1486-6c0c-4bd4-ac8b-800c4bf2176e', dir: '', box: [208, 69, 7, 12]}, // Flushing Ave @ Navy St
    {id: 'ddc62c2f-dab2-48e0-918e-742e62e78ec1', dir: '', box: [132, 146, 7, 12]}, // Fort Hamilton Pkwy @ 60 St
    {id: '1c51b3ec-3d29-4025-928d-4e182e7c0bd5', dir: '', box: [212, 109, 7, 12]}, // Grand Army Plaza
    {id: '7c92c63b-2786-4600-9108-62cea2806345', dir: '', box: [214, 32, 7, 12]}, // Grand Ave @ LIE
    {id: 'c173fe45-9067-4582-81ef-cab0aad56afd', dir: '', box: [197, 87, 7, 12]}, // Grand St (Borinquen PL) @ South 4 St
    {id: 'c733e881-862d-4874-9d00-9bfdc3b27cbc', dir: '', box: [238, 71, 7, 12]}, // Grand St @ Bowery
    {id: '6fc602cf-72c5-40cc-9a42-9a844de7bc1a', dir: 'Grand St eastbound', box: [199, 64, 7, 12]}, // Grand St @ Essex St
    {id: 'c74a2510-0ce0-48f2-8fbe-36fdd1a98379', dir: 'Hamilton Ave southbound', box: [191, 84, 7, 12]}, // Hamilton Ave @ Hamilton PL @ 15 St (S SR)
    {id: '5214cfe8-ccfc-42e9-8e2a-ff2865c1a518', dir: '', box: [168, 76, 7, 12]}, // Houston St @ Broadway
    {id: 'be732c0a-c4f8-4ae4-a751-1fc011f160e7', dir: '', box: [294, 96, 7, 12]}, // Hylan Blvd @ New Dorp Lane
    {id: '6e9a1a7e-63ad-4cab-b14a-1864040409fb', dir: 'Richmond Ave westbound', box: [106, 123, 11, 22]}, // Hylan Blvd @ Richmond Ave
    {id: 'a67d1358-ca36-4f9a-a432-056361f7c904', dir: '', box: [131, 116, 7, 12]}, // Hylan Blvd @ Seaview Ave
    {id: '76c47885-cc54-4e0d-989c-01cf1256dd1a', dir: '', box: [333, 44, 7, 12]}, // Jackson Ave @ 11 ST
    {id: '8a60eb4e-4069-4c0f-9bca-b8cc52915ffb', dir: '', box: [84, 83, 11, 22]}, // Jackson Ave @ 21 St
    {id: '21ca79e4-eec6-4073-914d-117409a7e677', dir: '', box: [160, 92, 7, 12]}, // Kissena Blvd @ LIE N S/R
    {id: '1546f761-039c-4b5c-af5e-75c83c9f603f', dir: 'Lexington Ave southbound', box: [18, 170, 7, 12]}, // Lexington Ave @ 42 St
    {id: 'a8389158-7e9c-4e57-8127-841f710582f8', dir: '', box: [157, 94, 9, 18]}, // Linden Blvd @ Pennsylvania Ave
    {id: 'a65f8b8a-c0ba-4138-81a5-783ba837490d', dir: '', box: [75, 157, 7, 12]}, // Major Deegan Expwy @ 225 St
    {id: '5e0c441b-7587-494c-aade-6fea9efc1c73', dir: '', box: [251, 76, 7, 12]}, // Malcolm X Blvd/Lenox Ave @ 110 St/CPN
    {id: 'ba4a1b3a-6e33-4742-a471-18f204f488ef', dir: '', box: [330, 39, 7, 12]}, // Metropolitan Ave @ Union Ave
    {id: '3c1e0011-7dbc-4bc9-af2d-e9347754bf91', dir: '', box: [91, 52, 7, 12]}, // Myrtle Ave @ 79 Lane - 73.74
    {id: '7be9623c-4f70-4815-bc54-5f0411491b83', dir: 'Narrows Rd S eastbound', box: [161, 53, 7, 12]}, // Narrows Rd South @ Fingerboard Rd
    {id: 'f25384ea-9cb3-4202-b271-358e3cc67701', dir: '', box: [166, 182, 7, 12]}, // Navy St @ Park Ave & Tillary St
    {id: 'f664cb82-a0fc-467e-9a6a-ca34c89cc63c', dir: '', box: [246, 76, 7, 12]}, // Northern Blvd @ Main St
    {id: '4d84b5d0-c9da-4916-8b0d-4f3d573d3509', dir: '', box: [133, 98, 7, 12]}, // Old Fulton @ Vine St @ Hicks St
    {id: '4284c61f-eb9c-419d-99e4-48a7ef681e62', dir: 'Williamsbridge Rd northbound', box: [255, 58, 7, 12]}, // PELHAM PKWY @ WILLIAMSBRIDGE RD
    {id: '41397b64-d035-4b41-a03e-170fe4103d89', dir: '', box: [271, 74, 7, 12]}, // Park Ave @ 79 St
    {id: 'cb43382f-7b5f-43a7-918b-607a69b2fb3a', dir: 'Pearl St westbound', box: [308, 90, 7, 12]}, // Pearl St @ Dover
    {id: '5c29ba71-1757-45db-8318-e1a2bad57e75', dir: 'Hillside Ave westbound', box: [199, 98, 9, 14]}, // Queens Blvd @ Hillside Ave
    {id: '5507fab3-3430-4747-a9ab-ed9f7b5ba959', dir: '', box: [173, 31, 9, 18]}, // Queens Blvd @ Jackson Ave
    {id: '98b37dd5-bd64-4ace-add0-37f5135df600', dir: 'St Nicholas Ave northbound', box: [310, 86, 7, 12]}, // St Nicholas Ave @ 125 St
    {id: 'f75d3433-3ee8-4406-b747-ca47098debd9', dir: 'Stillwell Ave northbound', box: [115, 111, 7, 12]}, // Stillwell Ave @ 86 St
    {id: '7e36617c-4210-4371-90df-89cfc2d25df2', dir: 'Van Dam St northbound', box: [241, 69, 7, 12]}, // Van Dam St Bet. 48 Ave & Hunter Pt
    {id: 'e8a479f8-5170-4f1f-b258-b9745c966c71', dir: '', box: [316, 162, 7, 12]}, // Vanderbilt Ave @ E 45 St
    {id: '58ca7f66-a60c-4b2d-9cb5-a68e8ac545ac', dir: 'Varick St southbound', box: [274, 76, 7, 12]}, // Varick st @ Broome st
    {id: 'db84e6bd-1436-4213-bbfb-f6e0ceab38c7', dir: 'Varick St southbound', box: [335, 17, 9, 14]}, // West Houston @ Varick St
    {id: 'b6847d0c-ee18-409e-a3b8-e68f8365047c', dir: '', box: [187, 82, 7, 12]}, // West St @ Clarkson
    {id: '67a4769b-dfb2-4a0d-9605-114df107646c', dir: '', box: [281, 49, 7, 12]}, // West St @ West Houston St
  ],
};
