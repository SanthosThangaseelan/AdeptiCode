import os
from dotenv import load_dotenv
from typing import Dict, Any

load_dotenv()

class Config:
    '''Configuration management for ML service'''

    # Database configuration
    DB_HOST = os.getenv('DB_HOST', 'localhost')
    DB_USER = os.getenv('DB_USER', 'root')
    DB_PASSWORD = os.getenv('DB_PASSWORD', '')
    DB_NAME = os.getenv('DB_NAME', 'adaptive_learning_platform')

    # ML Model configuration
    SENTENCE_TRANSFORMER_MODEL = os.getenv('SENTENCE_TRANSFORMER_MODEL', 'all-MiniLM-L6-v2')
    LOCAL_LLM_MODEL = os.getenv('LOCAL_LLM_MODEL', 'google/flan-t5-small')

    # BKT Model parameters
    BKT_PARAMS = {
        'p_L0': float(os.getenv('BKT_INITIAL_MASTERY', '0.2')),
        'p_T': float(os.getenv('BKT_LEARN_RATE', '0.15')),
        'p_G': float(os.getenv('BKT_GUESS_RATE', '0.1')),
        'p_S': float(os.getenv('BKT_SLIP_RATE', '0.1')),
    }

    # Service configuration
    ML_SERVICE_PORT = int(os.getenv('ML_SERVICE_PORT', '8000'))
    ML_SERVICE_HOST = os.getenv('ML_SERVICE_HOST', '0.0.0.0')

    # External API keys
    OPENAI_API_KEY = os.getenv('OPENAI_API_KEY')
    GEMINI_API_KEY = os.getenv('GEMINI_API_KEY')

    # File paths
    DATA_DIR = os.getenv('DATA_DIR', 'data')
    MODELS_DIR = os.getenv('MODELS_DIR', 'models')
    LOGS_DIR = os.getenv('LOGS_DIR', 'logs')

    # Application settings
    MASTERY_THRESHOLD = float(os.getenv('MASTERY_THRESHOLD', '0.8'))
    MAX_RECOMMENDATIONS = int(os.getenv('MAX_RECOMMENDATIONS', '10'))

    @classmethod
    def get_all_config(cls) -> Dict[str, Any]:
        '''Get all configuration as dictionary'''
        return {
            key: getattr(cls, key)
            for key in dir(cls)
            if not key.startswith('_') and not callable(getattr(cls, key))
        }
