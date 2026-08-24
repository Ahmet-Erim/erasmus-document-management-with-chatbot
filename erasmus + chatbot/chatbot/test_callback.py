import os
from dotenv import load_dotenv
load_dotenv()
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_core.callbacks import BaseCallbackHandler

class TestCallback(BaseCallbackHandler):
    def on_chat_model_end(self, response, **kwargs):
        print('message attrs:', dir(response.generations[0][0].message))
        print('message.usage_metadata:', getattr(response.generations[0][0].message, 'usage_metadata', None))
        print('llm_output:', response.llm_output)

llm = ChatGoogleGenerativeAI(model='gemini-3.5-flash', callbacks=[TestCallback()])
llm.invoke('Hi')

