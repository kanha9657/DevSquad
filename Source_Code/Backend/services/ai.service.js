// const analyzeWithFastAPI = async (complaint) => {
//   const response = await fetch(`${process.env.AI_SERVICE_URL}/draft`, {
//     method: "POST",
//     headers: {
//       "Content-Type": "application/json",
//       "x-service-api-key": process.env.AI_SERVICE_API_KEY,
//     },
//     body: JSON.stringify({
//       complaintId: complaint._id.toString(),
//       description: complaint.description,
//       location: complaint.location || null,
//     }),
//   });

//   // Read FastAPI response
//   const rawResponse = await response.json();

//   // Print complete response in Node.js terminal
//   console.log("\n========== FASTAPI RESPONSE ==========");
//   console.log("HTTP STATUS:", response.status);
//   console.log(JSON.stringify(rawResponse, null, 2));

//   // Handle errors
//   if (!response.ok) {
//     console.log("FASTAPI ERROR:", JSON.stringify(rawResponse));

//     throw new Error(
//       `FastAPI error (${response.status}): ${JSON.stringify(rawResponse)}`
//     );
//   }

//   return rawResponse;
// };

const analyzeWithFastAPI = async (complaint) => {
  const response = await fetch(`${process.env.AI_SERVICE_URL}/analyze`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-service-api-key": process.env.AI_SERVICE_API_KEY,
    },
    body: JSON.stringify({
      complaintId: complaint._id.toString(),
      description: complaint.description,
      location: complaint.location || null,
    }),
  });

  // Read FastAPI response
  const rawResponse = await response.json();

  // Print complete response in Node.js terminal
  console.log("\n========== FASTAPI RESPONSE ==========");
  console.log("HTTP STATUS:", response.status);
  console.log(JSON.stringify(rawResponse, null, 2));

  // Handle errors
  if (!response.ok) {
    console.log("FASTAPI ERROR:", JSON.stringify(rawResponse));

    throw new Error(
      `FastAPI error (${response.status}): ${JSON.stringify(rawResponse)}`
    );
  }

  return rawResponse;
};

export default analyzeWithFastAPI;
