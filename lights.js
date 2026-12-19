// Traffic lights that can be read from NYC DOT camera pictures (see "Lights" in README.md).
// Each entry: the camera id, the traffic its signal controls, and a box around the signal head in
// 352x240 picture pixels (pictures of another size are scaled to it). Boxes were marked by hand at
// night from a few minutes of pictures and checked frame by frame; the direction comes from the
// camera's "Facing ..." caption: a signal face pointed at the camera controls traffic heading the way
// the camera looks. Operators can re-aim these cameras, so a box can drift off its light over time.
// relay: the address of the picture relay (relay/worker.js). Empty turns the feature off.
window.NYC_LIGHTS = {
  checked: '2026-12-18',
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
  ],
};
