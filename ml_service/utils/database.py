import mysql.connector
from mysql.connector import pooling, Error
from typing import List, Dict, Any, Optional
import os
from dotenv import load_dotenv
import logging

load_dotenv()
logger = logging.getLogger(__name__)

class DatabaseManager:
    """Database manager for ML service with connection pooling"""
    
    def __init__(self):
        self.pool_config = {
            'host': os.getenv('DB_HOST', 'localhost'),
            'user': os.getenv('DB_USER', 'root'),
            'password': os.getenv('DB_PASSWORD', ''),
            'database': os.getenv('DB_NAME', 'adaptive_learning_platform'),
            'pool_name': 'ml_service_pool',
            'pool_size': 5,
            'pool_reset_session': True,
            'autocommit': True
        }
        
        self.connection_pool = None
        self._create_pool()
    
    def _create_pool(self):
        """Create database connection pool"""
        try:
            self.connection_pool = pooling.MySQLConnectionPool(**self.pool_config)
            logger.info("Database connection pool created successfully")
        except Error as e:
            logger.error(f"Error creating connection pool: {e}")
            # Don't raise exception, allow service to start without DB
    
    def get_connection(self):
        """Get connection from pool"""
        if not self.connection_pool:
            raise Exception("Database connection pool not available")
        try:
            return self.connection_pool.get_connection()
        except Error as e:
            logger.error(f"Error getting connection from pool: {e}")
            raise
    
    def execute(self, query: str, params: tuple = None):
        """Execute a query (INSERT, UPDATE, DELETE)"""
        if not self.connection_pool:
            return None
            
        connection = None
        cursor = None
        try:
            connection = self.get_connection()
            cursor = connection.cursor(dictionary=True)
            cursor.execute(query, params or ())
            connection.commit()
            return cursor.lastrowid
        except Error as e:
            if connection:
                connection.rollback()
            logger.error(f"Database execution error: {e}")
            return None
        finally:
            if cursor:
                cursor.close()
            if connection:
                connection.close()
    
    def fetch_one(self, query: str, params: tuple = None) -> Optional[Dict[str, Any]]:
        """Fetch single record"""
        if not self.connection_pool:
            return None
            
        connection = None
        cursor = None
        try:
            connection = self.get_connection()
            cursor = connection.cursor(dictionary=True)
            cursor.execute(query, params or ())
            result = cursor.fetchone()
            return result
        except Error as e:
            logger.error(f"Database fetch one error: {e}")
            return None
        finally:
            if cursor:
                cursor.close()
            if connection:
                connection.close()
    
    def fetch_all(self, query: str, params: tuple = None) -> List[Dict[str, Any]]:
        """Fetch multiple records"""
        if not self.connection_pool:
            return []
            
        connection = None
        cursor = None
        try:
            connection = self.get_connection()
            cursor = connection.cursor(dictionary=True)
            cursor.execute(query, params or ())
            results = cursor.fetchall()
            return results
        except Error as e:
            logger.error(f"Database fetch all error: {e}")
            return []
        finally:
            if cursor:
                cursor.close()
            if connection:
                connection.close()
