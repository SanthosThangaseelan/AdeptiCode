import numpy as np
import pandas as pd
from typing import List, Dict, Any, Optional
import json
import os
import pickle
import logging
from utils.database import DatabaseManager

logger = logging.getLogger(__name__)

class EmbeddingsModel:
    """
    Simplified embeddings model that works without sentence-transformers.
    Uses basic text matching for recommendations.
    """
    
    def __init__(self, model_name: str = 'all-MiniLM-L6-v2'):
        self.model_name = model_name
        self.model = None
        self.index = None
        self.resources_data = []
        self.db = DatabaseManager()
        
        self.resources_file = 'data/resources_cache.pkl'
        
        # Try to initialize with sentence transformers, fallback to simple matching
        try:
            self._initialize_model()
            self._load_or_create_index()
            self.use_embeddings = True
        except ImportError as e:
            logger.warning(f"Sentence transformers not available: {e}")
            logger.info("Using simple text matching instead")
            self.use_embeddings = False
            self._load_resources_simple()
        except Exception as e:
            logger.warning(f"Embeddings initialization failed: {e}")
            self.use_embeddings = False
            self._load_resources_simple()
    
    def _initialize_model(self):
        """Initialize the sentence transformer model"""
        from sentence_transformers import SentenceTransformer
        import faiss
        
        self.model = SentenceTransformer(self.model_name)
        self.embedding_dim = self.model.get_sentence_embedding_dimension()
        logger.info(f"Sentence transformer model loaded: {self.model_name}")
    
    def _load_or_create_index(self):
        """Load existing FAISS index or create new one"""
        import faiss
        
        if os.path.exists(self.resources_file):
            with open(self.resources_file, 'rb') as f:
                self.resources_data = pickle.load(f)
            logger.info(f"Loaded {len(self.resources_data)} resources from cache")
        else:
            self._create_index_from_database()
    
    def _load_resources_simple(self):
        """Load resources for simple text matching"""
        try:
            if not self.db:
                self.resources_data = self._get_default_resources()
                return
                
            query = '''
            SELECT id, title, url, description, source_type, concept_tags, difficulty_level
            FROM resources
            ORDER BY id
            '''
            resources = self.db.fetch_all(query)
            
            self.resources_data = []
            for resource in resources:
                concept_tags = json.loads(resource.get('concept_tags', '[]')) if resource.get('concept_tags') else []
                self.resources_data.append({
                    'id': resource['id'],
                    'title': resource['title'],
                    'url': resource['url'],
                    'description': resource.get('description', ''),
                    'source_type': resource.get('source_type', 'Article'),
                    'concept_tags': concept_tags,
                    'difficulty_level': resource.get('difficulty_level', 'Beginner')
                })
                
        except Exception as e:
            logger.error(f"Error loading resources: {e}")
            self.resources_data = self._get_default_resources()
    
    def _get_default_resources(self):
        """Get default resources if database is not available"""
        return [
            {
                'id': 1,
                'title': 'HTML Tutorial - W3Schools',
                'url': 'https://www.w3schools.com/html/',
                'description': 'Comprehensive HTML tutorial covering all basics',
                'source_type': 'Tutorial',
                'concept_tags': ['HTML Basics', 'Web Development'],
                'difficulty_level': 'Beginner'
            },
            {
                'id': 2,
                'title': 'JavaScript Guide - MDN',
                'url': 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide',
                'description': 'Complete JavaScript programming guide',
                'source_type': 'Documentation',
                'concept_tags': ['JavaScript Basics', 'Programming'],
                'difficulty_level': 'Intermediate'
            },
            {
                'id': 3,
                'title': 'CSS Tutorial',
                'url': 'https://www.w3schools.com/css/',
                'description': 'Learn CSS styling and layout',
                'source_type': 'Tutorial',
                'concept_tags': ['CSS Fundamentals', 'Web Design'],
                'difficulty_level': 'Beginner'
            }
        ]
    
    def _create_index_from_database(self):
        """Create FAISS index from resources in database"""
        try:
            import faiss
            
            if not self.db:
                self.resources_data = self._get_default_resources()
                return
                
            query = '''
            SELECT id, title, url, description, source_type, concept_tags, difficulty_level
            FROM resources
            ORDER BY id
            '''
            resources = self.db.fetch_all(query)
            
            if not resources:
                logger.warning("No resources found in database")
                self.resources_data = self._get_default_resources()
                return
            
            texts = []
            self.resources_data = []
            
            for resource in resources:
                concept_tags = json.loads(resource.get('concept_tags', '[]')) if resource.get('concept_tags') else []
                text = f"{resource['title']} {resource.get('description', '')} {' '.join(concept_tags)}"
                texts.append(text)
                
                self.resources_data.append({
                    'id': resource['id'],
                    'title': resource['title'],
                    'url': resource['url'],
                    'description': resource.get('description', ''),
                    'source_type': resource.get('source_type', 'Article'),
                    'concept_tags': concept_tags,
                    'difficulty_level': resource.get('difficulty_level', 'Beginner')
                })
            
            # Generate embeddings and create FAISS index
            embeddings = self.model.encode(texts)
            self.index = faiss.IndexFlatL2(self.embedding_dim)
            self.index.add(embeddings.astype('float32'))
            
            # Save cache
            os.makedirs('data', exist_ok=True)
            with open(self.resources_file, 'wb') as f:
                pickle.dump(self.resources_data, f)
            
            logger.info(f"Created embeddings index with {len(self.resources_data)} resources")
            
        except Exception as e:
            logger.error(f"Error creating index: {e}")
            self.use_embeddings = False
            self._load_resources_simple()
    
    def get_recommendations(self, concept_name: str, count: int = 5, 
                          difficulty_filter: Optional[str] = None) -> List[Dict[str, Any]]:
        """Get resource recommendations for a concept"""
        if self.use_embeddings and self.model and self.index:
            return self._get_recommendations_with_embeddings(concept_name, count, difficulty_filter)
        else:
            return self._get_recommendations_simple(concept_name, count, difficulty_filter)
    
    def _get_recommendations_with_embeddings(self, concept_name: str, count: int, difficulty_filter: Optional[str]) -> List[Dict[str, Any]]:
        """Get recommendations using embeddings"""
        try:
            if not self.resources_data:
                return []
            
            query_embedding = self.model.encode([concept_name])
            search_count = min(count * 2, len(self.resources_data))
            distances, indices = self.index.search(query_embedding.astype('float32'), search_count)
            
            recommendations = []
            for i, idx in enumerate(indices[0]):
                if idx >= len(self.resources_data):
                    continue
                    
                resource = self.resources_data[idx].copy()
                resource['similarity_score'] = float(1 / (1 + distances[0][i]))
                resource['reason'] = f"Closely related to {concept_name}"
                
                if difficulty_filter and resource['difficulty_level'] != difficulty_filter:
                    continue
                
                recommendations.append(resource)
                if len(recommendations) >= count:
                    break
            
            return recommendations
            
        except Exception as e:
            logger.error(f"Error with embedding recommendations: {e}")
            return self._get_recommendations_simple(concept_name, count, difficulty_filter)
    
    def _get_recommendations_simple(self, concept_name: str, count: int, difficulty_filter: Optional[str]) -> List[Dict[str, Any]]:
        """Get recommendations using simple text matching"""
        recommendations = []
        concept_lower = concept_name.lower()
        
        for resource in self.resources_data:
            # Check if concept matches title, description, or tags
            title_match = concept_lower in resource['title'].lower()
            desc_match = concept_lower in resource.get('description', '').lower()
            tag_match = any(concept_lower in tag.lower() for tag in resource.get('concept_tags', []))
            
            if title_match or desc_match or tag_match:
                if difficulty_filter and resource['difficulty_level'] != difficulty_filter:
                    continue
                
                # Simple scoring based on matches
                score = 0.0
                if title_match:
                    score += 0.6
                if desc_match:
                    score += 0.3
                if tag_match:
                    score += 0.1
                
                resource_copy = resource.copy()
                resource_copy['similarity_score'] = score
                resource_copy['reason'] = f"Related to {concept_name}"
                recommendations.append(resource_copy)
        
        # Sort by score and return top results
        recommendations.sort(key=lambda x: x['similarity_score'], reverse=True)
        return recommendations[:count]
    
    def add_resource(self, resource_data: Dict[str, Any]) -> bool:
        """Add a new resource (simplified for fallback mode)"""
        try:
            self.resources_data.append(resource_data)
            return True
        except Exception as e:
            logger.error(f"Error adding resource: {e}")
            return False
    
    def search_similar_concepts(self, concept_name: str, count: int = 5) -> List[str]:
        """Find similar concepts"""
        similar_concepts = set()
        concept_lower = concept_name.lower()
        
        for resource in self.resources_data:
            for tag in resource.get('concept_tags', []):
                if concept_lower in tag.lower() or tag.lower() in concept_lower:
                    similar_concepts.add(tag)
        
        return list(similar_concepts)[:count]
    
    def rebuild_index(self):
        """Rebuild the index"""
        try:
            if os.path.exists(self.resources_file):
                os.remove(self.resources_file)
            self._load_or_create_index()
            return True
        except Exception as e:
            logger.error(f"Error rebuilding index: {e}")
            return False
