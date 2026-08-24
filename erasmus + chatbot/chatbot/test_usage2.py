import os
from dotenv import load_dotenv
load_dotenv()
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.messages import HumanMessage

llm = ChatGoogleGenerativeAI(model="gemini-3.5-flash", temperature=0)

msg = HumanMessage(content="Hello world, how are you?")
response = llm.invoke([msg])

print("Response type:", type(response))
print("Response content:", response.content)
print("Usage metadata:", getattr(response, "usage_metadata", "Not found"))

# try to use get_num_tokens
try:
    tokens = llm.get_num_tokens("Hello world, how are you?")
    print("Tokens from get_num_tokens:", tokens)
except Exception as e:
    print("Error getting tokens:", e)
